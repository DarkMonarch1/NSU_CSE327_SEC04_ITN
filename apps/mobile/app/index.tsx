/**
 * Entry route: redirects to Course Radar or Login once auth state is ready
 */

import React from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { LoadingSpinner } from '@/components/UI';
import { landingHrefForRole } from '@/lib/landing';
import { isValidNsuStudentId } from '@/lib/nsu-student-id';

export default function Index() {
  const { session, isReady } = useAuth();
  const { colors } = useTheme();

  if (!isReady) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: colors.background,
        }}
      >
        <LoadingSpinner />
      </View>
    );
  }

  if (
    session &&
    session.role === 'student' &&
    !isValidNsuStudentId(session.studentId)
  ) {
    return <Redirect href="/login" />;
  }

  return <Redirect href={session ? landingHrefForRole(session.role) : '/login'} />;
}
