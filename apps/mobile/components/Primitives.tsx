import React from 'react';
import {
  Text as NativeText,
  TextInput as NativeTextInput,
  StyleSheet,
  type TextInputProps,
  type TextProps,
  type TextStyle,
} from 'react-native';

function defaultFontFamily(style: TextStyle | undefined): string {
  if (style?.fontFamily) return style.fontFamily;
  if (style?.fontWeight === '500') return 'Inter_500Medium';
  if (
    style?.fontWeight === '600' ||
    style?.fontWeight === '700' ||
    style?.fontWeight === '800' ||
    style?.fontWeight === 'bold'
  ) {
    return 'Inter_600SemiBold';
  }
  return 'Inter_400Regular';
}

export function Text({ style, ...props }: TextProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  return (
    <NativeText
      {...props}
      style={[{ fontFamily: defaultFontFamily(flattenedStyle) }, style]}
    />
  );
}

export function TextInput({ style, ...props }: TextInputProps) {
  const flattenedStyle = StyleSheet.flatten(style);
  return (
    <NativeTextInput
      {...props}
      style={[{ fontFamily: defaultFontFamily(flattenedStyle) }, style]}
    />
  );
}
