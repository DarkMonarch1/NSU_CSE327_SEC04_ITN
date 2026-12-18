/**
 * Animated Dark/Light theme toggle (Moon in light mode, Sun in dark mode).
 * Matches the web radial theme toggle behaviour with a smooth spring icon transition.
 */

import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, TouchableOpacity } from 'react-native';
import { Moon, Sun } from 'lucide-react-native';
import { useTheme } from '@/hooks/useTheme';

interface ThemeToggleProps {
  /** `dark` sits on navy headers; `light` sits on card/app surfaces. */
  tone?: 'dark' | 'light';
  size?: number;
}

export function ThemeToggle({ tone = 'dark', size = 34 }: ThemeToggleProps) {
  const { isDark, colors, toggleTheme } = useTheme();
  const progress = useRef(new Animated.Value(isDark ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(progress, {
      toValue: isDark ? 1 : 0,
      useNativeDriver: true,
      friction: 7,
      tension: 70,
    }).start();
  }, [isDark, progress]);

  const rotate = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  return (
    <TouchableOpacity
      onPress={toggleTheme}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      style={[
        styles.button,
        {
          width: size,
          height: size,
          borderRadius: size / 2.6,
          borderColor: tone === 'dark' ? 'rgba(255,255,255,0.22)' : colors.border,
          backgroundColor: tone === 'dark' ? 'rgba(255,255,255,0.14)' : colors.cardBackground,
        },
      ]}
    >
      <Animated.View style={{ transform: [{ rotate }] }}>
        {isDark ? (
          <Sun size={16} color="#FBBF24" />
        ) : (
          <Moon size={16} color={tone === 'dark' ? '#E2E8F0' : '#475569'} />
        )}
      </Animated.View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
