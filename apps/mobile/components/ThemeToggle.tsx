/**
 * Animated Dark/Light theme toggle (Moon in light mode, Sun in dark mode).
 * On press, measures the exact tap point in window coordinates and expands a
 * full-screen circular radial reveal of the incoming theme from radius 0 to the
 * screen diagonal over ~420ms (matching the web View Transition spread).
 */

import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  StyleSheet,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
} from 'react-native';
import { Moon, Sun } from 'lucide-react-native';
import { useTheme, LIGHT_COLORS, DARK_COLORS } from '@/hooks/useTheme';

interface ThemeToggleProps {
  /** `dark` sits on navy headers; `light` sits on card/app surfaces. */
  tone?: 'dark' | 'light';
  size?: number;
}

const REVEAL_DURATION_MS = 420;

interface RevealState {
  x: number;
  y: number;
  maxRadius: number;
  color: string;
}

export function ThemeToggle({ tone = 'dark', size = 34 }: ThemeToggleProps) {
  const { isDark, colors, setTheme } = useTheme();
  const { width, height } = useWindowDimensions();
  const progress = useRef(new Animated.Value(isDark ? 1 : 0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const buttonRef = useRef<View | null>(null);
  const animatingRef = useRef(false);
  const [revealState, setRevealState] = useState<RevealState | null>(null);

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

  const startReveal = (originX: number, originY: number, nextTheme: 'light' | 'dark') => {
    const x = Math.max(0, Math.min(width, originX));
    const y = Math.max(0, Math.min(height, originY));
    const maxRadius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const nextBackground = (nextTheme === 'dark' ? DARK_COLORS : LIGHT_COLORS).background;

    animatingRef.current = true;
    reveal.setValue(0);
    setRevealState({ x, y, maxRadius, color: nextBackground });

    Animated.timing(reveal, {
      toValue: 1,
      duration: REVEAL_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        setTheme(nextTheme);
      }
      setRevealState(null);
      animatingRef.current = false;
    });
  };

  const handleToggle = (event: GestureResponderEvent) => {
    if (animatingRef.current) return;
    const nextTheme: 'light' | 'dark' = isDark ? 'light' : 'dark';
    const pressX = event?.nativeEvent?.locationX;
    const pressY = event?.nativeEvent?.locationY;

    const node = buttonRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((bx, by, bw, bh) => {
        const localX =
          typeof pressX === 'number' && pressX >= 0 && pressX <= bw ? pressX : bw / 2;
        const localY =
          typeof pressY === 'number' && pressY >= 0 && pressY <= bh ? pressY : bh / 2;
        startReveal(bx + localX, by + localY, nextTheme);
      });
      return;
    }

    startReveal(width - 28, 28, nextTheme);
  };

  return (
    <>
      <TouchableOpacity
        ref={(node) => {
          buttonRef.current = node as unknown as View | null;
        }}
        onPress={handleToggle}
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
            <Moon size={16} color={tone === 'dark' ? '#E2E8F0' : colors.textSecondary} />
          )}
        </Animated.View>
      </TouchableOpacity>

      <Modal transparent visible={revealState !== null} animationType="none" statusBarTranslucent>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {revealState && (
            <Animated.View
              style={{
                position: 'absolute',
                left: revealState.x - revealState.maxRadius,
                top: revealState.y - revealState.maxRadius,
                width: revealState.maxRadius * 2,
                height: revealState.maxRadius * 2,
                borderRadius: revealState.maxRadius,
                backgroundColor: revealState.color,
                transform: [{ scale: reveal }],
              }}
            />
          )}
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  button: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
});
