/**
 * Entry route: redirects to Course Radar or Login once auth state is ready
 */

import React from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { Colors, LoadingSpinner } from '@/components/UI';

export default function Index() {
  const { session, isReady } = useAuth();

  if (!isReady) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: Colors.background,
        }}
      >
        <LoadingSpinner />
      </View>
    );
  }

  return <Redirect href={session ? '/(tabs)/catalog' : '/login'} />;
}
