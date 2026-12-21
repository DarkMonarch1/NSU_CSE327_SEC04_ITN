/**
 * Reusable UI components for the mobile app
 */

import React from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  Modal as RNModal,
  type TextStyle,
} from 'react-native';
import { Text, TextInput } from '@/components/Primitives';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { useTheme } from '@/hooks/useTheme';

// Colors matching the NSU brand
export const Colors = {
  nsuNavy: '#0F2942',
  nsuTeal: '#009688',
  nsuTealLight: '#E0F2F1',
  white: '#FFFFFF',
  background: '#F8FAFC',
  cardBackground: '#FFFFFF',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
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

export const Typography: Record<string, TextStyle> = {
  h1: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 28,
    fontWeight: '700',
    lineHeight: 36,
    letterSpacing: -0.56,
  },
  h2: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 22,
    fontWeight: '700',
    lineHeight: 30,
    letterSpacing: -0.44,
  },
  h3: {
    fontFamily: 'PlusJakartaSans_700Bold',
    fontSize: 18,
    fontWeight: '700',
    lineHeight: 24,
    letterSpacing: -0.36,
  },
  body: { fontFamily: 'Inter_400Regular', fontSize: 16, fontWeight: '400', lineHeight: 24 },
  bodyMedium: { fontFamily: 'Inter_500Medium', fontSize: 16, fontWeight: '500', lineHeight: 24 },
  bodyBold: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600', lineHeight: 24 },
  caption: { fontFamily: 'Inter_400Regular', fontSize: 14, fontWeight: '400', lineHeight: 20 },
  captionBold: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', lineHeight: 20 },
  small: { fontFamily: 'Inter_400Regular', fontSize: 12, fontWeight: '400', lineHeight: 16 },
  smallBold: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600', lineHeight: 16 },
  numeric: {
    fontFamily: 'Inter_500Medium',
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  numericBold: {
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
};

const baseStyles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  screenPadding: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.md,
    paddingBottom: Spacing.lg,
  },
  card: {
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    borderWidth: 1,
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
export function Screen({
  children,
  style,
  edges = ['left', 'right'],
  ...props
}: {
  children: React.ReactNode;
  style?: any;
  edges?: Edge[];
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[baseStyles.safeArea, { backgroundColor: colors.background }, style]} edges={edges} {...props}>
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

export function ScreenWithoutScroll({
  children,
  style,
  edges = ['left', 'right'],
  ...props
}: {
  children: React.ReactNode;
  style?: any;
  edges?: Edge[];
}) {
  const { colors } = useTheme();
  return (
    <SafeAreaView style={[baseStyles.safeArea, { backgroundColor: colors.background }, style]} edges={edges} {...props}>
      <View style={[baseStyles.screenPadding, { flex: 1 }, style]}>
        {children}
      </View>
    </SafeAreaView>
  );
}

export function Card({
  children,
  style,
  onPress,
  ...props
}: {
  children: React.ReactNode;
  style?: any;
  onPress?: () => void;
}) {
  const { colors } = useTheme();
  const themedCardStyle = [
    baseStyles.card,
    { backgroundColor: colors.cardBackground, borderColor: colors.border },
    style,
  ];
  if (onPress) {
    return (
      <TouchableOpacity
        style={themedCardStyle}
        onPress={onPress}
        activeOpacity={0.8}
        {...props}
      >
        {children}
      </TouchableOpacity>
    );
  }
  return (
    <View style={themedCardStyle} {...props}>
      {children}
    </View>
  );
}

export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={[baseStyles.spaceBetween, styles.sectionHeader]}>
      <View style={{ flex: 1, marginRight: Spacing.sm }}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle && <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>}
      </View>
      {action}
    </View>
  );
}

export function Divider({ style }: { style?: any } = {}) {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.border }, style]} />;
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
  const { colors } = useTheme();
  const hasError = !!error;
  return (
    <View style={styles.inputContainer}>
      {label && <Text style={[styles.inputLabel, { color: colors.textPrimary }]}>{label}</Text>}
      <View
        style={[
          styles.inputWrapper,
          { backgroundColor: colors.cardBackground, borderColor: hasError ? colors.error : colors.border },
          hasError && styles.inputError,
        ]}
      >
        <TextInput
          style={[
            styles.input,
            {
              color: colors.textPrimary,
              paddingRight: rightElement ? 48 : Spacing.md,
            },
            style,
          ]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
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
      {error && <Text style={[styles.inputErrorText, { color: colors.error }]}>{error}</Text>}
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
  const { colors, isDark } = useTheme();
  const isDisabled = disabled || loading;
  const backgroundColor = (() => {
    switch (variant) {
      case 'secondary': return isDark ? '#0F766E' : colors.nsuTeal;
      case 'outline': return 'transparent';
      case 'ghost': return 'transparent';
      case 'danger': return colors.error;
      default: return colors.nsuNavy;
    }
  })();

  const textColor = (() => {
    switch (variant) {
      case 'primary': return '#FFFFFF';
      case 'secondary': return '#FFFFFF';
      case 'outline': return colors.textPrimary;
      case 'ghost': return colors.textPrimary;
      case 'danger': return '#FFFFFF';
      default: return '#FFFFFF';
    }
  })();

  const borderColor = variant === 'outline' ? colors.border : 'transparent';
  const borderWidth = variant === 'outline' ? 2 : 0;

  const paddingVertical = size === 'sm' ? 10 : size === 'lg' ? 16 : 14;
  const paddingHorizontal = size === 'sm' ? 16 : size === 'lg' ? 24 : 20;
  const fontSize = size === 'sm' ? 14 : size === 'lg' ? 18 : 16;

  return (
    <TouchableOpacity
      style={[
        styles.button,
        {
          backgroundColor: isDisabled ? colors.border : backgroundColor,
          borderColor: isDisabled ? colors.border : borderColor,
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
export function Badge({
  children,
  variant = 'default',
  numeric = false,
  style,
  ...props
}: {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'error' | 'info' | 'credit';
  numeric?: boolean;
  style?: any;
}) {
  const { colors } = useTheme();
  const badgeColors: Record<string, { bg: string; text: string }> = {
    default: { bg: colors.border, text: colors.textSecondary },
    success: { bg: colors.successBg, text: colors.success },
    warning: { bg: colors.warningBg, text: colors.warning },
    error: { bg: colors.errorBg, text: colors.error },
    info: { bg: colors.infoBg, text: colors.info },
    credit: { bg: colors.indigoBg, text: colors.indigo },
  };

  const { bg, text } = badgeColors[variant] ?? badgeColors.default;

  return (
    <View
      style={[
        styles.badge,
        { backgroundColor: bg },
        style,
      ]}
      {...props}
    >
      <Text
        style={[
          styles.badgeText,
          (numeric || variant === 'credit') && Typography.numericBold,
          { color: text },
        ]}
      >
        {children}
      </Text>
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
  const { colors } = useTheme();
  return (
    <View style={[styles.loadingContainer, style]}>
      <ActivityIndicator size={size} color={colors.nsuTeal} />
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
  const { colors } = useTheme();
  return (
    <View style={styles.emptyState}>
      {icon && <View style={styles.emptyIcon}>{icon}</View>}
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{title}</Text>
      {subtitle && <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>}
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
  const { colors } = useTheme();
  const alertColors: Record<string, { bg: string; text: string; border: string }> = {
    info: { bg: colors.infoBg, text: colors.info, border: colors.info },
    success: { bg: colors.successBg, text: colors.success, border: colors.success },
    warning: { bg: colors.warningBg, text: colors.warning, border: colors.warning },
    error: { bg: colors.errorBg, text: colors.error, border: colors.error },
  };

  const { bg, text, border } = alertColors[variant];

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
  const { colors } = useTheme();
  return (
    <TouchableOpacity
      style={[
        styles.listItem,
        { backgroundColor: colors.cardBackground, borderColor: colors.border },
        style,
      ]}
      onPress={onPress}
      activeOpacity={0.8}
    >
      {leading && <View style={styles.listLeading}>{leading}</View>}
      <View style={styles.listContent}>
        <Text style={[styles.listTitle, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle && <Text style={[styles.listSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>}
      </View>
      {trailing && <View style={styles.listTrailing}>{trailing}</View>}
    </TouchableOpacity>
  );
}

// Header Component
export function Header({
  title,
  leftAction,
  rightAction,
  style,
}: {
  title: string;
  leftAction?: React.ReactNode;
  rightAction?: React.ReactNode;
  style?: any;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.cardBackground, borderBottomColor: colors.border }, style]}>
      {leftAction ? (
        <View style={styles.headerLeft}>{leftAction}</View>
      ) : (
        <View style={styles.headerSpacer} />
      )}
      <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>{title}</Text>
      {rightAction ? (
        <View style={styles.headerRight}>{rightAction}</View>
      ) : (
        <View style={styles.headerSpacer} />
      )}
    </View>
  );
}

// Modal Component using React Native Modal for proper full-screen overlay & Android Back handling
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
  const { colors } = useTheme();
  return (
    <RNModal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContainer, { backgroundColor: colors.cardBackground }]}>
          {title && (
            <View style={[styles.modalHeader, { borderBottomColor: colors.border }]}>
              <View style={{ width: 44 }} />
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{title}</Text>
              <TouchableOpacity onPress={onClose} style={styles.modalClose} accessibilityLabel="Close">
                <Text style={[styles.modalCloseText, { color: colors.textSecondary }]}>✕</Text>
              </TouchableOpacity>
            </View>
          )}
          <View style={styles.modalContent}>{children}</View>
        </View>
      </View>
    </RNModal>
  );
}

// Select/Picker Component using a modal option list (avoids Android's 3-button Alert limit)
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
  options: readonly { value: string; label: string }[];
  placeholder?: string;
  error?: string;
  style?: any;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = React.useState(false);
  const hasError = !!error;
  const selectedLabel = options.find((o) => o.value === value)?.label;

  return (
    <View style={[styles.inputContainer, style]}>
      {label && <Text style={[styles.inputLabel, { color: colors.textPrimary }]}>{label}</Text>}
      <TouchableOpacity
        onPress={() => setOpen(true)}
        activeOpacity={0.8}
        style={[
          styles.selectWrapper,
          { backgroundColor: colors.cardBackground, borderColor: hasError ? colors.error : colors.border },
          hasError && styles.selectError,
        ]}
      >
        <Text style={[styles.selectText, { color: selectedLabel ? colors.textPrimary : colors.textMuted }]}>
          {selectedLabel ?? placeholder ?? 'Select'}
        </Text>
        <Text style={[styles.selectChevron, { color: colors.textMuted }]}>▾</Text>
      </TouchableOpacity>
      {error && <Text style={[styles.inputErrorText, { color: colors.error }]}>{error}</Text>}

      <Modal visible={open} onClose={() => setOpen(false)} title={label ?? 'Select'}>
        <ScrollView style={{ maxHeight: 320 }} showsVerticalScrollIndicator={false}>
          {options.map((opt) => {
            const isSelected = opt.value === value;
            return (
              <TouchableOpacity
                key={opt.value}
                style={[
                  styles.selectOption,
                  isSelected && { backgroundColor: colors.nsuTeal + '22' },
                ]}
                onPress={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
              >
                <Text style={[styles.selectOptionText, { color: isSelected ? colors.nsuTeal : colors.textPrimary }, isSelected && styles.selectOptionTextActive]}>
                  {opt.label}
                </Text>
                {isSelected && <Text style={{ color: colors.nsuTeal, fontWeight: '700' }}>✓</Text>}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </Modal>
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
  },
  sectionSubtitle: {
    ...Typography.caption,
    marginTop: 2,
  },
  divider: {
    height: 1,
    marginVertical: Spacing.md,
  },
  inputContainer: {
    marginBottom: Spacing.md,
    width: '100%',
  },
  inputLabel: {
    ...Typography.captionBold,
    marginBottom: Spacing.xs,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    ...Typography.body,
  },
  inputError: {
    borderWidth: 1,
  },
  inputRightElement: {
    paddingRight: Spacing.md,
  },
  inputErrorText: {
    ...Typography.small,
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
    alignItems: 'center',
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
    textAlign: 'center',
  },
  emptySubtitle: {
    ...Typography.body,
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
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.sm,
    borderWidth: 1,
  },
  listLeading: { marginRight: Spacing.md },
  listContent: { flex: 1 },
  listTitle: { ...Typography.body },
  listSubtitle: { ...Typography.caption, marginTop: 2 },
  listTrailing: { marginLeft: Spacing.md },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
  },
  headerLeft: { width: 44 },
  headerRight: { width: 44, alignItems: 'flex-end' },
  headerSpacer: { width: 44 },
  headerTitle: { ...Typography.h3 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  modalContainer: {
    borderRadius: BorderRadius.lg,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
  },
  modalTitle: { ...Typography.h3, flex: 1, textAlign: 'center' },
  modalClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  modalCloseText: { fontSize: 20 },
  modalContent: {
    padding: Spacing.md,
    flexShrink: 1,
  },
  selectWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.md,
  },
  selectError: { borderWidth: 1 },
  selectText: { ...Typography.body, flex: 1 },
  selectChevron: { ...Typography.body, marginLeft: Spacing.sm },
  selectOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  selectOptionActive: {
    borderRadius: BorderRadius.md,
  },
  selectOptionText: {
    ...Typography.body,
  },
  selectOptionTextActive: {
    ...Typography.bodyBold,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default styles;
