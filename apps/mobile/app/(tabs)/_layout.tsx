/**
 * Tab navigation layout
 */

import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useAuth } from '@/hooks/useAuth';
import { Colors, Typography } from '@/components/UI';
import { GraduationCap, CalendarDays, FileCheck2, Users, Settings, BookOpen, AlertTriangle, ShieldCheck } from 'lucide-react-native';
import CatalogScreen from '@/app/(tabs)/catalog';
import ScheduleScreen from '@/app/(tabs)/schedule';
import TranscriptScreen from '@/app/(tabs)/transcript';
import FacultyScreen from '@/app/(tabs)/faculty';
import AdminScreen from '@/app/(tabs)/admin';

const Tab = createBottomTabNavigator();

const TAB_ICONS = {
  catalog: BookOpen,
  schedule: CalendarDays,
  transcript: FileCheck2,
  faculty: Users,
  admin: ShieldCheck,
};

function TabBarIcon({ focused, name }: { focused: boolean; name: keyof typeof TAB_ICONS }) {
  const Icon = TAB_ICONS[name];
  return (
    <Icon
      size={24}
      color={focused ? Colors.nsuTeal : Colors.textMuted}
      strokeWidth={focused ? 2.5 : 2}
    />
  );
}

export default function TabsLayout() {
  const { session, isReady } = useAuth();
  const role = session?.role;

  if (!isReady) {
    return null;
  }

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarIcon: ({ focused }) => (
          <TabBarIcon focused={focused} name={route.name as keyof typeof TAB_ICONS} />
        ),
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
          paddingBottom: 8,
          height: 60,
        },
        headerShown: false,
      })}
    >
      <Tab.Screen
        name="catalog"
        component={CatalogScreen}
        options={{ title: 'Course Radar' }}
      />
      <Tab.Screen
        name="schedule"
        component={ScheduleScreen}
        options={{ title: 'Auto-Advisor' }}
      />
      <Tab.Screen
        name="transcript"
        component={TranscriptScreen}
        options={{ title: 'Transcript' }}
      />
      {role === 'faculty' && (
        <Tab.Screen
          name="faculty"
          component={FacultyScreen}
          options={{ title: 'My Sections' }}
        />
      )}
      {role === 'admin' && (
        <Tab.Screen
          name="admin"
          component={AdminScreen}
          options={{ title: 'Admin' }}
        />
      )}
    </Tab.Navigator>
  );
}