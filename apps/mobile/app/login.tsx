import { useTheme, type ThemeColors } from '@/hooks/useTheme';
import { ThemeToggle } from '@/components/ThemeToggle';
/**
 * Login & Profile Setup Screen
 * Handles OTP authentication, quick sign-in, and student profile setup
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import { authApi, catalogApi } from '@/lib/api';
import {
  Colors,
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
import { NsuProgram } from '@/types/api';

const QUICK_ACCOUNTS = [
  {
    token: QUICK_SIGN_IN_TOKENS.student,
    name: 'Jihanur Rahman Ratul',
    email: 'jihanur.ratul.241@northsouth.edu',
    role: 'student' as const,
    icon: GraduationCap,
    color: Colors.nsuTeal,
    badge: 'CSE • 130 Cr',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.studentJunayed,
    name: 'Md Junayed Uddin',
    email: 'md.junayed.241@northsouth.edu',
    role: 'student' as const,
    icon: GraduationCap,
    color: Colors.nsuTeal,
    badge: 'CSE • 130 Cr',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.facultyItn,
    name: 'Intisar Tahmid Naheen [ITN]',
    email: 'intisar.naheen@northsouth.edu',
    role: 'faculty' as const,
    icon: BookOpen,
    color: Colors.indigo,
    badge: 'Faculty • ECE',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.facultyEce,
    name: 'Dr. Nova Ahmed [NvA]',
    email: 'nova.ahmed@northsouth.edu',
    role: 'faculty' as const,
    icon: Users,
    color: Colors.warning,
    badge: 'Faculty • ECE',
  },
  {
    token: QUICK_SIGN_IN_TOKENS.admin,
    name: 'NSU Registrar Admin',
    email: 'admin.registrar@northsouth.edu',
    role: 'admin' as const,
    icon: ShieldCheck,
    color: Colors.error,
    badge: 'Admin • Registrar',
  },
];

const NSU_STUDENT_ID_REGEX = /^\d{10}$/;

export default function LoginScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session, login, updateProfile, isReady } = useAuth();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'otp' | 'quick'>('otp');
  const [email, setEmail] = useState('');
  const [requestId, setRequestId] = useState('');
  const [demoCode, setDemoCode] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [otpError, setOtpError] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState(false);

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

  // Detect program from student ID suffix
  useEffect(() => {
    const cleanId = profileStudentId.replace(/\D/g, '');
    if (cleanId.length === 10 && programRegistry) {
      const suffix = cleanId.slice(-2);
      const program = programRegistry.find(p => p.idSuffixes.includes(suffix));
      setDetectedProgram(program ?? null);
    } else {
      setDetectedProgram(null);
    }
  }, [profileStudentId, programRegistry]);

  // Auto-redirect if already logged in (unless completing profile setup)
  useEffect(() => {
    if (isReady && session && !showProfileForm) {
      router.replace('/(tabs)/catalog');
    }
  }, [isReady, session, showProfileForm, router]);

  const handleRequestOtp = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.endsWith('@northsouth.edu')) {
      setOtpError('Please use your @northsouth.edu email address');
      return;
    }

    setIsLoading(true);
    setOtpError(undefined);
    try {
      const response = await authApi.requestOtp(normalizedEmail);
      setEmail(response.email);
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
        email: email.trim().toLowerCase(),
        code: cleanCode,
      });
      login(newSession);

      if (newSession.role === 'student' && !NSU_STUDENT_ID_REGEX.test(newSession.studentId)) {
        setShowProfileForm(true);
      } else {
        router.replace('/(tabs)/catalog');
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
      router.replace('/(tabs)/catalog');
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

  const handleSkipProfile = () => {
    setShowProfileForm(false);
    router.replace('/(tabs)/catalog');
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
                title="Skip for Now"
                variant="ghost"
                onPress={handleSkipProfile}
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
            <View style={styles.logo}>
              <GraduationCap size={40} color={c.white} />
            </View>
            <Text style={styles.appTitle}>SmartAdvisor NSU</Text>
            <Text style={styles.appSubtitle}>Autonomous Advising & Registration Engine</Text>
            <Text style={styles.courseInfo}>CSE 327 Sec 04 • Spring 2027</Text>
            <Text style={styles.supervisor}>Supervised by Intisar Tahmid Naheen [ITN]</Text>
          </View>

          <Divider style={{ marginTop: Spacing.lg, marginBottom: Spacing.lg }} />

          {/* Tab Selector */}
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

          {activeTab === 'otp' && (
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
                    Enter the 6-digit code sent to <Text style={{ fontWeight: '600' }}>{email}</Text>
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
                    Enter your @northsouth.edu email to receive a one-time code
                  </Text>

                  <Input
                    label="NSU Email"
                    value={email}
                    onChangeText={setEmail}
                    placeholder="your.name@northsouth.edu"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    error={otpError}
                  />

                  <Button
                    title="Send OTP Code"
                    onPress={handleRequestOtp}
                    loading={isLoading}
                    style={{ marginTop: Spacing.md }}
                  />
                </>
              )}
            </Card>
          )}

          {activeTab === 'quick' && (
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
  quickAccountCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: c.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: Spacing.sm,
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
