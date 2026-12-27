import { useTheme, type ThemeColors } from '@/hooks/useTheme';
import { ThemeToggle } from '@/components/ThemeToggle';
/**
 * Login & Profile Setup Screen
 * Handles OTP authentication, quick sign-in, and student profile setup
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Text, TextInput } from '@/components/Primitives';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { authApi, catalogApi } from '@/lib/api';
import {
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Input,
  Button,
  Badge,
  AlertBanner,
  Divider,
  SectionHeader,
  LoadingSpinner,
  Header,
  Modal,
} from '@/components/UI';
import {
  Mail,
  Lock,
  GraduationCap,
  Zap,
  ShieldCheck,
  BookOpen,
  Users,
  ChevronRight,
} from 'lucide-react-native';
import { QUICK_SIGN_IN_TOKENS } from '@/constants/api';
import { landingHrefForRole } from '@/lib/landing';
import {
  INVALID_NSU_STUDENT_ID_MESSAGE,
  isValidNsuStudentId,
} from '@/lib/nsu-student-id';
import { NsuProgram } from '@/types/api';

const QUICK_ACCOUNTS = [
  {
    token: QUICK_SIGN_IN_TOKENS.student,
    name: 'Jihanur Rahman Ratul',
    email: 'jihanur.ratul.241@northsouth.edu',
    role: 'student' as const,
    icon: GraduationCap,
    color: '#009688',
    badge: 'CSE • 130 Cr',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.facultyItn,
    name: 'Intisar Tahmid Naheen [ITN]',
    email: 'intisar.naheen@northsouth.edu',
    role: 'faculty' as const,
    icon: BookOpen,
    color: '#4F46E5',
    badge: 'Faculty • ECE',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.facultyEce,
    name: 'Dr. Nova Ahmed [NvA]',
    email: 'nova.ahmed@northsouth.edu',
    role: 'faculty' as const,
    icon: Users,
    color: '#F59E0B',
    badge: 'Faculty • ECE',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.admin,
    name: 'NSU Registrar Admin',
    email: 'admin.registrar@northsouth.edu',
    role: 'admin' as const,
    icon: ShieldCheck,
    color: '#EF4444',
    badge: 'Admin • Registrar',
  },
];

function getEmailLocalPart(value: string): string {
  return value.trim().replace(/@northsouth\.edu$/i, '').replace(/@.*$/, '').replace(/@/g, '');
}

export default function LoginScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session, login, logout, updateProfile, isReady } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'otp' | 'quick'>('otp');
  const [emailLocalPart, setEmailLocalPart] = useState('');
  const [requestId, setRequestId] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otpError, setOtpError] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  // Hidden Quick Sign-In: 5 taps on the emblem within 3 seconds, then code 1234.
  const [quickUnlocked, setQuickUnlocked] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const emblemTapTimes = useRef<number[]>([]);

  // Profile setup state
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileStudentId, setProfileStudentId] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [programRegistry, setProgramRegistry] = useState<NsuProgram[] | null>(null);
  const [detectedProgram, setDetectedProgram] = useState<NsuProgram | null>(null);

  // Fetch program registry on mount
  useEffect(() => {
    catalogApi.getNsuPrograms()
      .then(setProgramRegistry)
      .catch(console.error);
  }, []);

  // Detect program from student ID suffix (strict official batch + program code)
  useEffect(() => {
    const cleanId = profileStudentId.replace(/\D/g, '');
    if (isValidNsuStudentId(cleanId) && programRegistry) {
      const suffix = cleanId.slice(-2);
      const program = programRegistry.find(p => p.idSuffixes.includes(suffix));
      setDetectedProgram(program ?? null);
    } else {
      setDetectedProgram(null);
    }
  }, [profileStudentId, programRegistry]);

  // Auto-redirect if already logged in (unless completing a required profile)
  useEffect(() => {
    if (!isReady || !session) return;
    if (
      session.role === 'student' &&
      !isValidNsuStudentId(session.studentId) &&
      !showProfileForm
    ) {
      setProfileStudentId('');
      setProfileName(session.name ?? '');
      setShowProfileForm(true);
      return;
    }
    if (!showProfileForm) {
      router.replace(landingHrefForRole(session.role));
    }
  }, [isReady, session, showProfileForm, router]);

  const handleEmblemTap = () => {
    const now = Date.now();
    const recent = emblemTapTimes.current.filter((t) => now - t <= 3000);
    recent.push(now);
    emblemTapTimes.current = recent;
    if (recent.length >= 5) {
      emblemTapTimes.current = [];
      setAccessCode('');
      setAccessError(null);
      setShowAccessModal(true);
    }
  };

  const handleUnlockQuick = () => {
    if (accessCode.trim() !== '1234') {
      setAccessError('Invalid access code');
      return;
    }
    setQuickUnlocked(true);
    setActiveTab('quick');
    setShowAccessModal(false);
    setAccessCode('');
    setAccessError(null);
  };

  const handleRequestOtp = async () => {
    const normalizedEmail = `${emailLocalPart.trim().toLowerCase()}@northsouth.edu`;
    if (!emailLocalPart.trim()) {
      setOtpError('Enter your NSU username');
      return;
    }

    setIsLoading(true);
    setOtpError(undefined);
    try {
      const response = await authApi.requestOtp(normalizedEmail);
      setRequestId(response.requestId);
      setDemoCode(response.demoCode ?? null);
      setCode('');
      setShowOtpInput(true);
    } catch (error: any) {
      setOtpError(error.message ?? 'Failed to send OTP. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    const cleanCode = code.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      setOtpError('Please enter the 6-digit code');
      return;
    }

    setIsLoading(true);
    setOtpError(undefined);
    try {
      const newSession = await authApi.verifyOtp({
        requestId,
        email: `${emailLocalPart.trim().toLowerCase()}@northsouth.edu`,
        code: cleanCode,
        rememberDevice,
      });
      login(newSession);

      if (newSession.role === 'student' && !isValidNsuStudentId(newSession.studentId)) {
        setProfileName(newSession.name ?? '');
        setProfileStudentId('');
        setShowProfileForm(true);
      } else {
        router.replace(landingHrefForRole(newSession.role));
      }
    } catch (error: any) {
      setOtpError(error.message ?? 'Invalid code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickAccountSignIn = async (account: typeof QUICK_ACCOUNTS[0]) => {
    setIsLoading(true);
    try {
      await authApi.setStoredToken(account.token);
      const serverSession = await authApi.getMe();
      const enrichedSession = {
        ...serverSession,
        name: serverSession.name ?? account.name,
      };
      await authApi.setStoredSession(enrichedSession);
      login(enrichedSession);
      router.replace(landingHrefForRole(enrichedSession.role));
    } catch (error: any) {
      await authApi.logout();
      Alert.alert(
        'Quick Sign-In Failed',
        error?.message ?? 'Could not verify demo account with server. Please try OTP login.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    const studentId = profileStudentId.replace(/\D/g, '').slice(0, 10);
    const name = profileName.trim().replace(/\s+/g, ' ');

    if (studentId.length !== 10) {
      setProfileError('Enter your real 10-digit NSU Student ID (e.g. 2412159042).');
      return;
    }
    if (!isValidNsuStudentId(studentId)) {
      setProfileError(INVALID_NSU_STUDENT_ID_MESSAGE);
      return;
    }
    if (name.length < 2) {
      setProfileError('Enter your full display name.');
      return;
    }

    setProfileSaving(true);
    setProfileError(null);
    try {
      await updateProfile(studentId, name);
      setShowProfileForm(false);
      router.replace('/(tabs)/catalog');

    } catch (error: any) {
      setProfileError(error.message ?? 'Failed to save profile. Please try again.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleSkipProfile = async () => {
    if (session?.role === 'student' && !isValidNsuStudentId(session.studentId)) {
      await logout();
      setShowProfileForm(false);
      router.replace('/login');
      return;
    }
    setShowProfileForm(false);
    router.replace(landingHrefForRole(session?.role));
  };

  if (!isReady) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }} edges={['top', 'bottom', 'left', 'right']}>
        <LoadingSpinner />
      </Screen>
    );
  }

  if (showProfileForm) {
    return (
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: c.background }}
        keyboardVerticalOffset={0}
      >
        <SafeAreaView style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{
              paddingHorizontal: Spacing.md,
              paddingTop: Spacing.md,
              paddingBottom: Spacing.lg,
            }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={{ alignItems: 'flex-end', marginBottom: Spacing.sm }}>
              <ThemeToggle tone="light" />
            </View>
            <Header title="Complete Profile" />
            <Divider />

            <Card style={{ marginBottom: Spacing.lg }}>
              <View style={{ alignItems: 'center', marginBottom: Spacing.md }}>
                <GraduationCap size={48} color={c.nsuTeal} />
                <Text style={{ ...Typography.h3, color: c.textPrimary, marginTop: Spacing.sm }}>
                  NSU Student Profile
                </Text>
                <Text style={{ ...Typography.body, color: c.textSecondary, marginTop: Spacing.xs, textAlign: 'center' }}>
                  Enter your 10-digit NSU Student ID to unlock program-specific advising
                </Text>
              </View>

              <Input
                label="Full Name"
                value={profileName}
                onChangeText={setProfileName}
                placeholder="e.g. Jihanur Rahman Ratul"
                autoCapitalize="words"
              />

              <Input
                label="NSU Student ID (10 digits)"
                value={profileStudentId}
                onChangeText={(text) => setProfileStudentId(text.replace(/\D/g, '').slice(0, 10))}
                placeholder="e.g. 2412159042"
                keyboardType="numeric"
                style={Typography.numeric}
                autoCapitalize="none"
                maxLength={10}
              />

              {detectedProgram && (
                <View style={styles.detectedProgram}>
                  <GraduationCap size={16} color={c.indigo} />
                  <Text style={{ ...Typography.captionBold, color: c.indigo, marginLeft: Spacing.xs }}>
                    {detectedProgram.code} • {detectedProgram.requiredCredits} Cr
                  </Text>
                  <Text style={{ ...Typography.caption, color: c.textSecondary, marginLeft: Spacing.xs, flex: 1 }}>
                    {detectedProgram.name}
                  </Text>
                </View>
              )}

              {profileStudentId.length === 10 && !isValidNsuStudentId(profileStudentId) && (
                <AlertBanner
                  message={INVALID_NSU_STUDENT_ID_MESSAGE}
                  variant="error"
                  style={{ marginTop: Spacing.sm }}
                />
              )}

              {profileError && (
                <AlertBanner message={profileError} variant="error" style={{ marginTop: Spacing.md }} />
              )}

              <Button
                title="Save & Continue"
                onPress={handleSaveProfile}
                loading={profileSaving}
                style={{ marginTop: Spacing.md }}
              />

              <Button
                title={
                  session?.role === 'student' && !isValidNsuStudentId(session.studentId)
                    ? 'Sign Out'
                    : 'Skip for Now'
                }
                variant="ghost"
                onPress={() => void handleSkipProfile()}
                style={{ marginTop: Spacing.sm }}
              />
            </Card>
          </ScrollView>
        </SafeAreaView>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.md,
            paddingBottom: Spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={{ alignItems: 'flex-end', marginBottom: Spacing.sm }}>
            <ThemeToggle tone="light" />
          </View>

          {/* Logo & Title */}
          <View style={styles.logoContainer}>
            <TouchableOpacity
              style={styles.logo}
              activeOpacity={0.9}
              onPress={handleEmblemTap}
              accessibilityRole="button"
              accessibilityLabel="SmartAdvisor NSU emblem"
            >
              <GraduationCap size={40} color={c.white} />
            </TouchableOpacity>
            <Text style={styles.appTitle}>SmartAdvisor NSU</Text>
            <Text style={styles.appSubtitle}>Autonomous Advising & Registration Engine</Text>
            <Text style={styles.courseInfo}>CSE 327 Sec 04 • Spring 2027</Text>
            <Text style={styles.supervisor}>Supervised by Intisar Tahmid Naheen [ITN]</Text>
          </View>

          <Divider style={{ marginTop: Spacing.lg, marginBottom: Spacing.lg }} />

          {/* Tab Selector (Quick Sign-In stays hidden until emblem unlock) */}
          {quickUnlocked && (
            <View style={styles.tabSelector}>
              <TouchableOpacity
                style={[
                  styles.tabButton,
                  activeTab === 'otp' && styles.tabButtonActive,
                ]}
                onPress={() => setActiveTab('otp')}
              >
                <Mail size={20} color={activeTab === 'otp' ? c.white : c.textSecondary} />
                <Text style={[
                  Typography.captionBold,
                  { color: activeTab === 'otp' ? c.white : c.textSecondary, marginLeft: Spacing.xs },
                ]}>
                  OTP Login
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.tabButton,
                  activeTab === 'quick' && styles.tabButtonActive,
                ]}
                onPress={() => setActiveTab('quick')}
              >
                <Zap size={20} color={activeTab === 'quick' ? c.white : c.textSecondary} />
                <Text style={[
                  Typography.captionBold,
                  { color: activeTab === 'quick' ? c.white : c.textSecondary, marginLeft: Spacing.xs },
                ]}>
                  Quick Sign-In
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {(!quickUnlocked || activeTab === 'otp') && (
            <Card style={{ marginTop: Spacing.lg }}>
              {showOtpInput ? (
                <>
                  <View style={styles.otpHeader}>
                    <Lock size={24} color={c.nsuTeal} />
                    <Text style={{ ...Typography.h3, color: c.textPrimary, marginLeft: Spacing.sm }}>
                      Verify Code
                    </Text>
                  </View>
                  <Text style={styles.otpSubtitle}>
                    Enter the 6-digit code sent to{' '}
                    <Text style={{ fontWeight: '600' }}>
                      {`${emailLocalPart.trim().toLowerCase()}@northsouth.edu`}
                    </Text>
                  </Text>

                  {demoCode && (
                    <AlertBanner
                      message={`Demo OTP Code: ${demoCode}`}
                      variant="info"
                      style={{ marginBottom: Spacing.md }}
                    />
                  )}

                  <Input
                    label="6-Digit Verification Code"
                    value={code}
                    onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
                    maxLength={6}
                    keyboardType="numeric"
                    autoCapitalize="none"
                    placeholder="000000"
                    error={otpError}
                  />

                  <Button
                    title="Verify & Sign In"
                    onPress={handleVerifyOtp}
                    loading={isLoading}
                    style={{ marginTop: Spacing.md }}
                  />

                  <Button
                    title="Resend Code"
                    variant="ghost"
                    onPress={handleRequestOtp}
                    disabled={isLoading}
                    style={{ marginTop: Spacing.sm }}
                  />

                  <Button
                    title="Back"
                    variant="outline"
                    onPress={() => {
                      setShowOtpInput(false);
                      setOtpError(undefined);
                    }}
                    style={{ marginTop: Spacing.sm }}
                  />
                </>
              ) : (
                <>
                  <View style={styles.otpHeader}>
                    <Mail size={24} color={c.nsuTeal} />
                    <Text style={{ ...Typography.h3, color: c.textPrimary, marginLeft: Spacing.sm }}>
                      Sign In with NSU Email
                    </Text>
                  </View>
                  <Text style={styles.otpSubtitle}>
                    Enter your NSU username to receive a one-time code
                  </Text>

                  <View style={styles.usernameInputContainer}>
                    <Text style={styles.usernameInputLabel}>NSU Username</Text>
                    <View style={styles.usernameInputRow}>
                      <TextInput
                        style={styles.usernameInput}
                        value={emailLocalPart}
                        onChangeText={(text) => setEmailLocalPart(getEmailLocalPart(text))}
                        placeholder="first.last"
                        placeholderTextColor={c.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                      />
                      <View style={styles.usernameSuffix}>
                        <Text style={{ ...Typography.small, color: c.textSecondary }}>
                          @northsouth.edu
                        </Text>
                      </View>
                    </View>
                    {otpError && <Text style={styles.usernameInputError}>{otpError}</Text>}
                  </View>

                  <Button
                    title="Send One-Time Code"
                    onPress={handleRequestOtp}
                    loading={isLoading}
                    style={{ marginTop: Spacing.md }}
                  />

                  <TouchableOpacity
                    style={styles.rememberRow}
                    onPress={() => setRememberDevice((prev) => !prev)}
                    activeOpacity={0.8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: rememberDevice }}
                  >
                    <View style={[styles.checkbox, rememberDevice && styles.checkboxChecked]}>
                      {rememberDevice && <Text style={styles.checkmark}>✓</Text>}
                    </View>
                    <Text style={styles.rememberLabel}>Remember on this device</Text>
                  </TouchableOpacity>
                </>
              )}
            </Card>
          )}

          {quickUnlocked && activeTab === 'quick' && (
            <Card style={{ marginTop: Spacing.lg }}>
              <SectionHeader title="Pre-Registered NSU Accounts" subtitle="One-tap sign in verified against server" />

              {QUICK_ACCOUNTS.map((account) => (
                <TouchableOpacity
                  key={account.token}
                  style={styles.quickAccountCard}
                  onPress={() => handleQuickAccountSignIn(account)}
                  disabled={isLoading}
                  activeOpacity={0.8}
                >
                  <View style={[styles.quickAccountIcon, { backgroundColor: account.color + '20' }]}>
                    <account.icon size={24} color={account.color} />
                  </View>
                  <View style={styles.quickAccountInfo}>
                    <Text style={styles.quickAccountName}>{account.name}</Text>
                    <Text style={styles.quickAccountEmail}>{account.email}</Text>
                    <Badge variant="default" style={styles.quickAccountBadge}>
                      {account.badge}
                    </Badge>
                  </View>
                  <ChevronRight size={20} color={c.textMuted} />
                </TouchableOpacity>
              ))}
            </Card>
          )}

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerText}>
              SmartAdvisor NSU — CSE 327 Sec 04
            </Text>
            <Text style={styles.footerText}>
              Supervised by Intisar Tahmid Naheen [ITN]
            </Text>
          </View>
        </ScrollView>
        <Modal
          visible={showAccessModal}
          onClose={() => {
            setShowAccessModal(false);
            setAccessError(null);
            setAccessCode('');
          }}
          title="Unlock Quick Sign-In"
        >
          <Text style={{ ...Typography.caption, color: c.textSecondary, marginBottom: Spacing.md }}>
            Enter the access code to reveal pre-registered accounts.
          </Text>
          <Input
            label="Access Code"
            value={accessCode}
            onChangeText={(text) => {
              setAccessCode(text.replace(/\D/g, '').slice(0, 4));
              setAccessError(null);
            }}
            keyboardType="numeric"
            autoCapitalize="none"
            placeholder="••••"
            error={accessError ?? undefined}
            maxLength={4}
          />
          <Button title="Unlock" onPress={handleUnlockQuick} />
        </Modal>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  logoContainer: {
    alignItems: 'center',
    marginBottom: Spacing.lg,
  },
  logo: {
    width: 80,
    height: 80,
    borderRadius: BorderRadius.lg,
    backgroundColor: c.nsuNavy,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: c.nsuNavy,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 8,
  },
  appTitle: {
    ...Typography.h1,
    color: c.textPrimary,
    marginTop: Spacing.md,
  },
  appSubtitle: {
    ...Typography.body,
    color: c.textSecondary,
    marginTop: Spacing.xs,
    textAlign: 'center',
  },
  courseInfo: {
    ...Typography.captionBold,
    ...Typography.numericBold,
    color: c.nsuTeal,
    marginTop: Spacing.xs,
  },
  supervisor: {
    ...Typography.small,
    color: c.textMuted,
    marginTop: Spacing.xs,
  },
  tabSelector: {
    flexDirection: 'row',
    backgroundColor: c.border,
    borderRadius: BorderRadius.md,
    padding: 4,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.sm,
  },
  tabButtonActive: {
    backgroundColor: c.nsuNavy,
  },
  otpHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  otpSubtitle: {
    ...Typography.body,
    color: c.textSecondary,
    marginBottom: Spacing.lg,
    lineHeight: 22,
  },
  usernameInputContainer: {
    width: '100%',
  },
  usernameInputLabel: {
    ...Typography.captionBold,
    color: c.textPrimary,
    marginBottom: Spacing.xs,
  },
  usernameInputRow: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
    overflow: 'hidden',
  },
  usernameInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: 14,
    ...Typography.body,
    color: c.textPrimary,
  },
  usernameSuffix: {
    height: '100%',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderLeftWidth: 1,
    borderLeftColor: c.border,
    backgroundColor: c.background,
  },
  usernameInputError: {
    ...Typography.small,
    color: c.error,
    marginTop: Spacing.xs,
  },
  quickAccountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: Spacing.sm,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: Spacing.md,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.sm,
  },
  checkboxChecked: {
    backgroundColor: c.nsuTeal,
    borderColor: c.nsuTeal,
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 15,
  },
  rememberLabel: {
    ...Typography.small,
    color: c.textSecondary,
    flex: 1,
  },
  quickAccountIcon: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  quickAccountInfo: { flex: 1 },
  quickAccountName: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  quickAccountEmail: {
    ...Typography.caption,
    color: c.textSecondary,
    marginTop: 2,
  },
  quickAccountBadge: { marginTop: Spacing.sm },
  footer: {
    alignItems: 'center',
    marginTop: Spacing.xl,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  footerText: {
    ...Typography.small,
    color: c.textMuted,
  },
  detectedProgram: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: c.indigoBg,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.md,
  },
});
