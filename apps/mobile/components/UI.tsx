/**
 * Reusable UI components for the mobile app
 */

import React from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, ScrollView, KeyboardAvoidingView, Platform, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { clsx } from 'clsx';

// Colors matching the NSU brand
export const Colors = {
  nsuNavy: '#0F2942',
  nsuTeal: '#009688',
  nsuTealLight: '#E0F2F1',
  white: '#FFFFFF',
  background: '#F8FAFC',
  cardBackground: '#FFFFFF',
  textPrimary: '#1E293B',
  textSecondary: '#64748B',
  textMuted: '#94A3B8',
  border: '#E2E8F0',
  borderFocus: '#009688',
  error: '#EF4444',
  errorBg: '#FEF2F2',
  success: '#10B981',
  successBg: '#ECFDF5',
  warning: '#F59E0B',
  warningBg: '#FFFBEB',
  info: '#3B82F6',
  infoBg: '#EFF6FF',
  indigo: '#4F46E5',
  indigoBg: '#EEF2FF',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
};

export const BorderRadius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  full: 9999,
};

export const Typography = {
  h1: { fontSize: 28, fontWeight: '700' as const, lineHeight: 36 },
  h2: { fontSize: 22, fontWeight: '700' as const, lineHeight: 30 },
  h3: { fontSize: 18, fontWeight: '600' as const, lineHeight: 24 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 24 },
  bodyBold: { fontSize: 16, fontWeight: '600' as const, lineHeight: 24 },
  caption: { fontSize: 14, fontWeight: '400' as const, lineHeight: 20 },
  captionBold: { fontSize: 14, fontWeight: '600' as const, lineHeight: 20 },
  small: { fontSize: 12, fontWeight: '400' as const, lineHeight: 16 },
  smallBold: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16 },
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  safeArea: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  screenPadding: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  card: {
    backgroundColor: Colors.cardBackground,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  spaceBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

// Layout Components
export function Screen({ children, style, ...props }: { children: React.ReactNode; style?: any }) {
  return (
    <SafeAreaView style={[baseStyles.safeArea, style]} {...props}>
      <ScrollView
        contentContainerStyle={[baseStyles.screenPadding, style]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScreenWithoutScroll({ children, style, ...props }: { children: React.ReactNode; style?: any }) {
  return (
    <SafeAreaView style={[baseStyles.safeArea, style]} {...props}>
      <View style={[baseStyles.screenPadding, style, { flex: 1 }]}>
        {children}
      </View>
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, ...props }: { children: React.ReactNode; style?: any; onPress?: () => void }) {
  const Component = onPress ? TouchableOpacity : View;
  return (
    <Component
      style={[baseStyles.card, style]}
      onPress={onPress}
      activeOpacity={0.8}
      {...props}
    >
      {children}
    </Component>
  );
}

export function SectionHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <View style={[baseStyles.row, styles.sectionHeader]}>
      <View>
        <Text style={styles.sectionTitle}>{title}</Text>
        {subtitle && <Text style={styles.sectionSubtitle}>{subtitle}</Text>}
      </View>
      {action}
    </View>
  );
}

export function Divider({ style }: { style?: any } = {}) {
  return <View style={[styles.divider, style]} />;
}

// Input Components
export function Input({
  label,
  value,
  onChangeText,
  placeholder,
  error,
  secureTextEntry = false,
  keyboardType = 'default',
  autoCapitalize = 'sentences',
  rightElement,
  style,
  maxLength,
  ...props
}: {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
  secureTextEntry?: boolean;
  keyboardType?: 'default' | 'email-address' | 'numeric' | 'phone-pad';
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  rightElement?: React.ReactNode;
  style?: any;
  maxLength?: number;
  multiline?: boolean;
  numberOfLines?: number;
}) {
  const hasError = !!error;
  return (
    <View style={styles.inputContainer}>
      {label && <Text style={styles.inputLabel}>{label}</Text>}
      <View style={styles.inputWrapper}>
        <TextInput
          style={[
            styles.input,
            hasError && styles.inputError,
            { paddingRight: rightElement ? 48 : 0 },
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          secureTextEntry={secureTextEntry}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          maxLength={maxLength}
          textContentType={keyboardType === 'email-address' ? 'emailAddress' : undefined}
          {...props}
        />
        {rightElement && (
          <View style={styles.inputRightElement}>{rightElement}</View>
        )}
      </View>
      {error && <Text style={styles.inputErrorText}>{error}</Text>}
    </View>
  );
}

// Button Components
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  leftIcon,
  rightIcon,
  style,
  ...props
}: {
  title: string;
  onPress?: () => void;
  variant?: 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  style?: any;
}) {
  const isDisabled = disabled || loading;
  const backgroundColor = (() => {
    switch (variant) {
      case 'primary': return Colors.nsuNavy;
      case 'secondary': return Colors.nsuTeal;
      case 'outline': return 'transparent';
      case 'ghost': return 'transparent';
      case 'danger': return Colors.error;
      default: return Colors.nsuNavy;
    }
  })();
  
  const textColor = (() => {
    switch (variant) {
      case 'primary': return Colors.white;
      case 'secondary': return Colors.white;
      case 'outline': return Colors.nsuNavy;
      case 'ghost': return Colors.nsuNavy;
      case 'danger': return Colors.white;
      default: return Colors.white;
    }
  })();
  
  const borderColor = variant === 'outline' ? Colors.nsuNavy : 'transparent';
  const borderWidth = variant === 'outline' ? 2 : 0;

  const paddingVertical = size === 'sm' ? 10 : size === 'lg' ? 16 : 14;
  const paddingHorizontal = size === 'sm' ? 16 : size === 'lg' ? 24 : 20;
  const fontSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16;

  return (
    <TouchableOpacity
      style={[
        styles.button,
        {
          backgroundColor: isDisabled ? Colors.border : backgroundColor,
          borderColor: isDisabled ? Colors.border : borderColor,
          borderWidth,
          paddingVertical,
          paddingHorizontal,
        },
        style,
      ]}
      onPress={onPress}
      disabled={isDisabled}
      activeOpacity={0.85}
      {...props}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={styles.buttonContent}>
          {leftIcon}
          <Text style={[{ color: textColor, fontSize, fontWeight: '600' }, Typography.bodyBold]}>{title}</Text>
          {rightIcon}
        </View>
      )}
    </TouchableOpacity>
  );
}

// Badge Components
export function Badge({ children, variant = 'default', style, ...props }: { children: React.ReactNode; variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'credit'; style?: any }) {
  const colors: Record<string, { bg: string; text: string }> = {
    default: { bg: Colors.border, text: Colors.textSecondary },
    success: { bg: Colors.successBg, text: Colors.success },
    warning: { bg: Colors.warningBg, text: Colors.warning },
    error: { bg: Colors.errorBg, text: Colors.error },
    info: { bg: Colors.infoBg, text: Colors.info },
    credit: { bg: Colors.indigoBg, text: Colors.indigo },
  };
  
  const { bg, text } = colors[variant] ?? colors.default;
  
  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: bg },
        style,
      ]}
      {...props}
    >
      <Text style={[styles.badgeText, { color: text }]}>{children}</Text>
    </View>
  );
}

// Credit Badge Component
export function CreditBadge({ credits }: { credits: number }) {
  return (
    <Badge variant="credit" style={styles.creditBadge}>
      {credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}
    </Badge>
  );
}

// Loading and Empty States
export function LoadingSpinner({ size = 'large', style }: { size?: 'small' | 'large'; style?: any }) {
  return (
    <View style={[styles.loadingContainer, style]}>
      <ActivityIndicator size={size} color={Colors.nsuTeal} />
    </View>
  );
}

export function EmptyState({
  title,
  subtitle,
  icon,
  action,
}: {
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <View style={styles.emptyState}>
      {icon && <View style={styles.emptyIcon}>{icon}</View>}
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle && <Text style={styles.emptySubtitle}>{subtitle}</Text>}
      {action && <View style={styles.emptyAction}>{action}</View>}
    </View>
  );
}

// Alert Banner
export function AlertBanner({
  message,
  variant = 'info',
  onDismiss,
  style,
}: {
  message: string;
  variant?: 'info' | 'success' | 'warning' | 'error';
  onDismiss?: () => void;
  style?: any;
}) {
  const colors: Record<string, { bg: string; text: string; border: string }> = {
    info: { bg: Colors.infoBg, text: Colors.info, border: Colors.info },
    success: { bg: Colors.successBg, text: Colors.success, border: Colors.success },
    warning: { bg: Colors.warningBg, text: Colors.warning, border: Colors.warning },
    error: { bg: Colors.errorBg, text: Colors.error, border: Colors.error },
  };
  
  const { bg, text, border } = colors[variant];
  
  return (
    <View style={[styles.alertBanner, { backgroundColor: bg, borderLeftColor: border }, style]}>
      <View style={styles.alertContent}>
        <Text style={[styles.alertText, { color: text }]}>{message}</Text>
      </View>
      {onDismiss && (
        <TouchableOpacity onPress={onDismiss} style={styles.alertDismiss}>
          <Text style={{ color: text, fontWeight: '600' }}>✕</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// List Item Component
export function ListItem({
  title,
  subtitle,
  leading,
  trailing,
  onPress,
  style,
}: {
  title: string;
  subtitle?: string;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  style?: any;
}) {
  return (
    <TouchableOpacity
      style={[styles.listItem, style]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {leading && <View style={styles.listLeading}>{leading}</View>}
      <View style={styles.listContent}>
        <Text style={styles.listTitle}>{title}</Text>
        {subtitle && <Text style={styles.listSubtitle}>{subtitle}</Text>}
      </View>
      {trailing && <View style={styles.listTrailing}>{trailing}</View>}
    </TouchableOpacity>
  );
}

// Header Component
export function Header({ title, leftAction, rightAction, style }: {
  title: string;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  style?: any;
}) {
  return (
    <View style={[styles.header, style]}>
      {leftAction ? (
        <View style={styles.headerLeft}>{leftAction}</View>
      ) : (
        <View style={styles.headerSpacer} />
      )}
      <Text style={styles.headerTitle}>{title}</Text>
      {rightAction ? (
        <View style={styles.headerRight}>{rightAction}</View>
      ) : (
        <View style={styles.headerSpacer} />
      )}
    </View>
  );
}

// Modal Component
export function Modal({
  visible,
  onClose,
  children,
  title,
}: {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  if (!visible) return null;
  
  return (
    <View style={styles.modalOverlay} onStartShouldSetResponder={() => true}>
      <View style={styles.modalContainer}>
        {title && (
          <View style={styles.modalHeader}>
            {title && <Text style={styles.modalTitle}>{title}</Text>}
            {onClose && (
              <TouchableOpacity onPress={onClose} style={styles.modalClose}>
                <Text style={styles.modalCloseText}>✕</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        <View style={styles.modalContent}>{children}</View>
      </View>
    </View>
  );
}

// Select/Picker Component
export function Select({
  label,
  value,
  onChange,
  options,
  placeholder,
  error,
  style,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder?: string;
  error?: string;
  style?: any;
}) {
  const hasError = !!error;
  
  return (
    <View style={styles.inputContainer}>
      {label && <Text style={styles.inputLabel}>{label}</Text>}
      <View style={[styles.selectWrapper, hasError && styles.selectError]}>
        <Text style={[styles.selectText, { color: value ? Colors.textPrimary : Colors.textMuted }]}>
          {value ? options.find(o => o.value === value)?.label : placeholder ?? 'Select'}
        </Text>
      </View>
      {error && <Text style={styles.inputErrorText}>{error}</Text>}
      <TouchableOpacity
        onPress={() => {
          // In a real app, this would open a modal/bottom sheet picker
          // For now, we'll use Alert as a simple picker
          Alert.alert(
            label ?? 'Select',
            '',
            options.map(opt => ({
              text: opt.label,
              onPress: () => onChange(opt.value),
            })),
            { cancelable: true }
          );
        }}
        style={StyleSheet.absoluteFill}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  sectionHeader: {
    marginBottom: Spacing.md,
    width: '100%',
  },
  sectionTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  sectionSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.border,
    marginVertical: Spacing.md,
  },
  inputContainer: {
    marginBottom: Spacing.md,
    width: '100%',
  },
  inputLabel: {
    ...Typography.captionBold,
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    ...Typography.body,
    color: Colors.textPrimary,
  },
  inputError: {
    borderColor: Colors.error,
  },
  inputRightElement: {
    paddingRight: Spacing.md,
  },
  inputErrorText: {
    ...Typography.small,
    color: Colors.error,
    marginTop: Spacing.xs,
  },
  button: {
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    width: '100%',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  badge: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.full,
    alignSelf: 'flex-start',
  },
  badgeText: {
    ...Typography.smallBold,
  },
  creditBadge: {
    minWidth: 56,
    textAlign: 'center',
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.xl,
    gap: Spacing.md,
  },
  emptyIcon: {
    opacity: 0.5,
  },
  emptyTitle: {
    ...Typography.h3,
    color: Colors.textPrimary,
    textAlign: 'center',
  },
  emptySubtitle: {
    ...Typography.body,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  emptyAction: {
    marginTop: Spacing.sm,
  },
  alertBanner: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderLeftWidth: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  alertContent: { flex: 1 },
  alertText: { ...Typography.body },
  alertDismiss: { padding: Spacing.xs },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  listLeading: { marginRight: Spacing.md },
  listContent: { flex: 1 },
  listTitle: { ...Typography.body, color: Colors.textPrimary },
  listSubtitle: { ...Typography.caption, color: Colors.textSecondary, marginTop: 2 },
  listTrailing: { marginLeft: Spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    backgroundColor: Colors.white,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  headerLeft: { width: 44 },
  headerRight: { width: 44, alignItems: 'flex-end' },
  headerSpacer: { width: 44 },
  headerTitle: { ...Typography.h3, color: Colors.textPrimary },
  modalOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  modalContainer: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.lg,
    maxHeight: '85%',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalTitle: { ...Typography.h3, color: Colors.textPrimary, flex: 1, textAlign: 'center' },
  modalClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalCloseText: { fontSize: 24, color: Colors.textSecondary },
  modalContent: { maxHeight: '70%' },
  selectWrapper: {
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  selectError: { borderColor: Colors.error },
  selectText: { ...Typography.body },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default styles;