'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { api, NsuProgramRegistry } from '@/lib/api';
import {
  INVALID_NSU_STUDENT_ID_MESSAGE,
  isValidNsuStudentId,
} from '@/lib/nsu-student-id';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  GraduationCap,
  Users,
  Lock,
  ArrowRight,
  Activity,
  CheckCircle2,
  Mail,
  Code,
  LogOut
} from 'lucide-react';

function homeRouteForRole(role: UserRole): string {
  if (role === 'faculty' || role.startsWith('chair_')) return '/faculty/exceptions';
  if (role === 'admin') return '/admin/health';
  return '/student/dashboard';
}

function isValidStudentId(value: string): boolean {
  return isValidNsuStudentId(value);
}

function getEmailLocalPart(value: string): string {
  return value.trim().replace(/@northsouth\.edu$/i, '').replace(/@.*$/, '').replace(/@/g, '');
}

export default function LoginPage() {
  const router = useRouter();
  const {
    session,
    isLoading,
    isReady,
    error,
    requestOtp,
    verifyOtp,
    loginWithToken,
    updateProfile,
    logout,
    isLoggedIn,
    clearError
  } = useAuth();

  const [activeTab, setActiveTab] = useState<UserRole>('student');
  const [emailLocalPart, setEmailLocalPart] = useState('');
  const [requestId, setRequestId] = useState<string>('');
  const [code, setCode] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [rememberDevice, setRememberDevice] = useState(true);

  // Hidden Quick Sign-In: 5 taps on the emblem within 3 seconds, then code 1234.
  const [quickUnlocked, setQuickUnlocked] = useState(false);
  const [showAccessModal, setShowAccessModal] = useState(false);
  const [accessCode, setAccessCode] = useState('');
  const [accessError, setAccessError] = useState<string | null>(null);
  const emblemTapTimes = useRef<number[]>([]);

  // Student profile setup / edit (real 10-digit NSU ID + display name)
  const [showProfileForm, setShowProfileForm] = useState(false);
  const [profileReviewComplete, setProfileReviewComplete] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileStudentId, setProfileStudentId] = useState('');
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileSaving, setProfileSaving] = useState(false);

  // Registry used to preview the program implied by the typed NSU ID suffix.
  const [programRegistry, setProgramRegistry] = useState<NsuProgramRegistry | null>(null);
  const profileReviewTokenRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .listNsuPrograms()
      .then((registry) => {
        if (!cancelled) setProgramRegistry(registry);
      })
      .catch(() => {
        // Preview only; the API resolves and persists the program on save.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Students confirm their NSU ID after every sign-in, including persisted sessions.
  useEffect(() => {
    if (!isReady) return;
    if (!session) {
      profileReviewTokenRef.current = null;
      return;
    }
    if (session.role === 'student') {
      if (profileReviewComplete) {
        router.replace(homeRouteForRole(session.role));
        return;
      }
      if (profileReviewTokenRef.current !== session.token) {
        profileReviewTokenRef.current = session.token;
        setProfileStudentId(isValidStudentId(session.studentId) ? session.studentId : '');
        setProfileName(session.name ?? '');
        setProfileError(null);
        setShowProfileForm(true);
        void api.getStudentTranscript(session.token).then(({ record }) => {
          if (profileReviewTokenRef.current !== session.token) return;
          if (record.studentId) setProfileStudentId(record.studentId);
          if (record.name) setProfileName(record.name);
        }).catch(() => {
          // The student can confirm or edit the ID without a transcript response.
        });
      }
      return;
    }
    router.replace(homeRouteForRole(session.role));
  }, [isReady, session, profileReviewComplete, router]);

  const detectedProgram =
    programRegistry && isValidStudentId(profileStudentId)
      ? programRegistry.programs.find((program) =>
          program.idSuffixes.includes(profileStudentId.slice(-2))
        ) ?? null
      : null;

  const handleRoleTabChange = (role: UserRole) => {
    setActiveTab(role);
    clearError();
    setLocalError(null);
    setEmailLocalPart('');
    setCode('');
    setShowOtpInput(false);
    setDevCodeHint(null);
  };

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

  const handleUnlockQuickAccess = (e: React.FormEvent) => {
    e.preventDefault();
    if (accessCode.trim() !== '1234') {
      setAccessError('Invalid access code');
      return;
    }
    setQuickUnlocked(true);
    setShowAccessModal(false);
    setAccessCode('');
    setAccessError(null);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setLocalError(null);
    const normalizedEmail = `${emailLocalPart.trim().toLowerCase()}@northsouth.edu`;
    if (!emailLocalPart.trim()) {
      setLocalError('Enter your NSU username.');
      return;
    }
    try {
      const rawGrace = typeof window !== 'undefined' ? window.localStorage.getItem('smartadvisor.grace_session') : null;
      if (rawGrace) {
        const parsed = JSON.parse(rawGrace) as { email?: string; token?: string; expiresAt?: number };
        if (parsed.email === normalizedEmail && parsed.token && typeof parsed.expiresAt === 'number' && Date.now() < parsed.expiresAt) {
          const restored = await loginWithToken(parsed.token);
          if (restored.role === 'student') return;
          router.push(homeRouteForRole(restored.role));
          return;
        }
      }
    } catch {
      // Fall through to normal OTP request
    }
    try {
      const result = await requestOtp(normalizedEmail);
      setRequestId(result.requestId);
      setDevCodeHint(result.demoCode ?? null);
      setShowOtpInput(true);
    } catch {
      // Error surfaced via useAuth().error
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    clearError();
    setLocalError(null);
    if (code.length !== 6) {
      setLocalError('Please enter the 6-digit OTP code.');
      return;
    }
    try {
      profileReviewTokenRef.current = null;
      setProfileReviewComplete(false);
      const verifiedEmail = `${emailLocalPart.trim().toLowerCase()}@northsouth.edu`;
      const verifiedSession = await verifyOtp(
        verifiedEmail,
        requestId,
        code,
        rememberDevice
      );
      if (typeof window !== 'undefined' && verifiedSession?.token) {
        window.localStorage.setItem(
          'smartadvisor.grace_session',
          JSON.stringify({
            email: verifiedEmail,
            token: verifiedSession.token,
            expiresAt: Date.now() + 30 * 60 * 1000,
          })
        );
      }
      if (verifiedSession.role === 'student') return;
      router.push(homeRouteForRole(verifiedSession.role));
    } catch {
      // Error surfaced via useAuth().error
    }
  };

  const handleQuickAccountSignIn = async (token: string) => {
    clearError();
    setLocalError(null);
    try {
      profileReviewTokenRef.current = null;
      setProfileReviewComplete(false);
      const verifiedSession = await loginWithToken(token);
      if (verifiedSession.role === 'student') return;
      router.push(homeRouteForRole(verifiedSession.role));
    } catch {
      // Error surfaced via useAuth().error
    }
  };

  const handleOpenProfileEditor = async () => {
    if (!session) return;

    setShowProfileForm(true);
    setProfileError(null);
    setProfileStudentId(isValidStudentId(session.studentId) ? session.studentId : '');
    setProfileName('');

    try {
      const { record } = await api.getStudentTranscript(session.token);
      if (record.studentId) setProfileStudentId(record.studentId);
      if (record.name) setProfileName(record.name);
    } catch {
      // The form still works; the student can type the values manually.
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    clearError();

    const studentId = profileStudentId.replace(/\D/g, '').slice(0, 10);
    const name = profileName.trim().replace(/\s+/g, ' ');

    if (!/^\d{10}$/.test(studentId)) {
      setProfileError('Enter your real 10-digit NSU Student ID (e.g. 2412159042).');
      return;
    }
    if (!isValidNsuStudentId(studentId)) {
      setProfileError(INVALID_NSU_STUDENT_ID_MESSAGE);
      return;
    }
    if (name.length < 2) {
      setProfileError('Enter your full display name as it appears on your NSU record.');
      return;
    }

    setProfileSaving(true);
    try {
      const updated = await updateProfile(studentId, name);
      setProfileReviewComplete(true);
      setShowProfileForm(false);
      router.push(homeRouteForRole(updated.role));
    } catch (err) {
      setProfileError((err as Error).message || 'Could not save your student profile.');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleLogout = () => {
    setProfileReviewComplete(false);
    profileReviewTokenRef.current = null;
    logout();
    router.push('/login');
  };

  // Wait for persisted-session hydration before showing the login form.
  if (!isReady) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
          Verifying saved session...
        </div>
      </div>
    );
  }

  // If already logged in, show active session card with direct portal navigation
  if (isLoggedIn && session) {
    const needsStudentProfile =
      session.role === 'student' && !isValidStudentId(session.studentId);

    if (session.role === 'student' && (needsStudentProfile || showProfileForm)) {
      const displayedProfileError = profileError || error;

      return (
        <div className="min-h-[calc(100vh-2.75rem)] bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200/90 p-8">
            <div className="text-center mb-6">
              <div className="w-14 h-14 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center mx-auto mb-4">
                <GraduationCap className="w-7 h-7" />
              </div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">
                {needsStudentProfile ? 'Complete Student Profile' : 'Confirm / Edit Student ID'}
              </h2>
              <p className="text-slate-600 text-sm">
                Signed in as{' '}
                <span className="font-mono font-semibold text-slate-900">{session.email}</span>
              </p>
              <p className="text-xs text-slate-500 mt-2">
                Confirm or edit your 10-digit NSU Student ID. Your program is detected as you type
                and the profile is saved before opening the dashboard.
              </p>
            </div>

            {displayedProfileError && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                {displayedProfileError}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Full Display Name
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value.replace(/[^a-zA-Z\s]/g, ''))}
                  required
                  maxLength={80}
                  placeholder="A-Z"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  NSU Student ID
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  name="nsu-student-id"
                  value={/^\d+$/.test(profileStudentId) ? profileStudentId : ''}
                  onChange={(e) =>
                    setProfileStudentId(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  required
                  maxLength={10}
                  placeholder="1-9"
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white transition-all"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Exactly 10 digits, as printed on your NSU ID card. The last two digits must be an
                  official NSU program code (batch 151&ndash;271).
                </p>
                {profileStudentId.length === 10 && !isValidNsuStudentId(profileStudentId) && (
                  <p className="text-[10px] text-rose-600 mt-1">
                    {INVALID_NSU_STUDENT_ID_MESSAGE}
                  </p>
                )}
                {detectedProgram && (
                  <div
                    title={detectedProgram.name}
                    className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-100 rounded-lg px-2.5 py-1.5"
                  >
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" />
                    <span className="whitespace-nowrap">
                      {detectedProgram.code} &bull; {detectedProgram.requiredCredits} Cr
                    </span>
                    <span className="font-normal text-indigo-500 truncate">
                      {detectedProgram.name}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={profileSaving || isLoading}
                className="w-full py-3 px-4 rounded-xl bg-[#0F2942] hover:bg-[#0B3B59] disabled:bg-slate-400 text-white text-sm font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {profileSaving || isLoading ? (
                  <span className="animate-pulse">Saving Profile...</span>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Continue to Dashboard →</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between">
              {!needsStudentProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileForm(false);
                    setProfileError(null);
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Cancel
                </button>
              ) : (
                <span className="text-[11px] text-slate-400">
                  Your Student ID is never shared publicly.
                </span>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-[calc(100vh-2.75rem)] bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200/90 p-8">
          <div className="text-center">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Authenticated Session</h2>
            <p className="text-slate-600 text-sm mb-2">
              Signed in as <span className="font-mono font-semibold text-slate-900">{session.email}</span>
            </p>
            <div className="inline-block px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-bold uppercase tracking-wider mb-4">
              Role: {session.role}
            </div>
            {session.role === 'student' && (
              <p className="text-xs text-slate-500 font-mono mb-1">
                NSU Student ID: <span className="font-mono font-bold text-slate-900 tabular-nums">{session.studentId}</span>
              </p>
            )}
            <p className="text-xs text-slate-400 mb-6">
              Session expires: {new Date(session.expiresAt).toLocaleString()}
            </p>
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => router.push(homeRouteForRole(session.role))}
                className="w-full py-3 px-4 rounded-xl bg-nsu-navy hover:bg-nsu-teal text-white text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Open {session.role.toUpperCase()} Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              {session.role === 'student' && (
                <button
                  type="button"
                  onClick={handleOpenProfileEditor}
                  className="w-full py-2.5 px-4 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <GraduationCap className="w-4 h-4" />
                  Edit Student Profile
                </button>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                Sign out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const displayedError = localError || error;

  return (
    <div className="min-h-screen w-full relative bg-slate-50 dark:bg-slate-950 selection:bg-teal-500 selection:text-white overflow-x-hidden">
      <ThemeToggle tone="light" className="fixed top-4 right-4 z-50 shadow-sm" />
      <div className="w-full min-h-screen grid grid-cols-1 lg:grid-cols-2 items-stretch">
        {/* Left Dark Navy Hero Panel */}
      <div className="bg-[#0F2942] text-white p-6 sm:p-10 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 -mr-24 -mt-24 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -ml-24 -mb-24 w-96 h-96 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none"></div>

        <div>
          {/* Top Status Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs text-teal-300 font-mono tracking-wide mb-8">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            RDS GATEWAY LIVE &bull; NSU Official &bull; Bashundhara Campus
          </div>

          <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white mb-4 leading-tight">
            Register smarter, <br />
            <span className="bg-clip-text text-transparent bg-gradient-to-r from-teal-400 via-sky-300 to-indigo-300">
              not harder.
            </span>
          </h1>

          <p className="text-slate-300 text-sm sm:text-base max-w-lg leading-relaxed mb-10 font-normal">
            Autonomous advising and registration engine engineered to eliminate launch-minute seat contention,
            prerequisite errors, and manual approval bottlenecks.
          </p>

          {/* 3 Glass KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-10">
            <div className="p-4 rounded-xl bg-white/5 backdrop-blur-md border border-white/10 hover:border-teal-400/30 transition-all">
              <div className="text-xl sm:text-2xl font-black text-white tabular-nums">10,000+</div>
              <div className="text-xs text-slate-400 mt-1 font-medium">Concurrent Users</div>
              <div className="text-[10px] text-teal-400 mt-0.5">Stress-Tested</div>
            </div>

            <div className="p-4 rounded-xl bg-white/5 backdrop-blur-md border border-white/10 hover:border-teal-400/30 transition-all">
              <div className="text-xl sm:text-2xl font-black text-white tabular-nums">&lt;200 ms</div>
              <div className="text-xs text-slate-400 mt-1 font-medium">P95 Latency</div>
              <div className="text-[10px] text-teal-400 mt-0.5">SLA Target Met</div>
            </div>

            <div className="p-4 rounded-xl bg-white/5 backdrop-blur-md border border-white/10 hover:border-teal-400/30 transition-all">
              <div className="text-xl sm:text-2xl font-black text-white tabular-nums">&le;500 ms</div>
              <div className="text-xs text-slate-400 mt-1 font-medium">Seat State Sync</div>
              <div className="text-[10px] text-teal-400 mt-0.5">Redis Pub/Sub</div>
            </div>
          </div>
        </div>

        {/* Academic Supervision Badge */}
        <div className="pt-6 border-t border-white/10 text-xs text-slate-400 space-y-1">
          <div className="font-semibold text-slate-300">North South University &bull; Dept. of ECE</div>
          <div>
            <strong>Course:</strong> <span className="font-mono tabular-nums">CSE 327 Sec 04</span> (Software Engineering) &bull; <strong>Supervisor:</strong>{' '}
            Intisar Tahmid Naheen [ITN]
          </div>
        </div>
      </div>

      {/* Right Authentication Card */}
      <div className="flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200/90 dark:border-slate-800 p-5 sm:p-8 lg:p-10">
          {/* Header & Registration Phase Badge */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={handleEmblemTap}
                aria-label="SmartAdvisor NSU emblem"
                title="SmartAdvisor NSU"
                className="w-10 h-10 rounded-xl bg-[#0F2942] text-white flex items-center justify-center shrink-0 shadow-sm cursor-pointer transition-transform active:scale-95"
              >
                <GraduationCap className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  {showOtpInput ? 'Enter OTP Code' : 'Portal Gateway'}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {showOtpInput
                    ? 'We sent a 6-digit code to your NSU email'
                    : 'Select role and authenticate'}
                </p>
              </div>
            </div>
            <span className="self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-sm dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Phase 2 Registration Slot: Open
            </span>
          </div>

          {/* Show error message */}
          {displayedError && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
              {displayedError}
            </div>
          )}

          {showOtpInput && devCodeHint && (
            <div className="mb-4 p-3 rounded-lg bg-teal-50 border border-teal-200 text-teal-800 text-xs font-mono flex items-center justify-between">
              <span>Dev OTP Code: <strong>{devCodeHint}</strong></span>
              <button
                type="button"
                onClick={() => setCode(devCodeHint)}
                className="underline font-bold cursor-pointer"
              >
                Auto-fill
              </button>
            </div>
          )}

          {/* Interactive Role Switcher Tabs */}
          {!showOtpInput && (
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-xl mb-6">
              <button
                type="button"
                onClick={() => handleRoleTabChange('student')}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'student'
                    ? 'bg-white text-nsu-navy shadow-sm border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <GraduationCap className="w-3.5 h-3.5 text-indigo-600" />
                Student
              </button>

              <button
                type="button"
                onClick={() => handleRoleTabChange('faculty')}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'faculty'
                    ? 'bg-white text-nsu-navy shadow-sm border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-teal-600" />
                Faculty
              </button>

              <button
                type="button"
                onClick={() => handleRoleTabChange('admin')}
                className={`py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                  activeTab === 'admin'
                    ? 'bg-white text-nsu-navy shadow-sm border border-slate-200/60'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Activity className="w-3.5 h-3.5 text-rose-600" />
                IT Admin
              </button>
            </div>
          )}

          {/* Sign In Form */}
          {!showOtpInput ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  Institutional Email Address
                </label>
                <div className="relative">
                  <div className="absolute left-3 top-2.5 text-slate-400">
                    <Mail className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={emailLocalPart}
                    onChange={(e) => setEmailLocalPart(getEmailLocalPart(e.target.value))}
                    required
                    autoComplete="username"
                    className="w-full pl-10 pr-40 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white dark:focus:bg-slate-950 transition-all"
                    placeholder="first.last"
                  />
                  <span className="absolute inset-y-0 right-0 flex items-center rounded-r-xl border-l border-slate-200 bg-slate-100 px-3 text-xs font-mono text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    @northsouth.edu
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Only @northsouth.edu addresses are accepted
                </p>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={rememberDevice}
                    onChange={(e) => setRememberDevice(e.target.checked)}
                    className="rounded text-nsu-teal focus:ring-nsu-teal"
                  />
                  Remember on this device
                </label>
                <span className="flex items-center gap-1 text-slate-400 font-mono text-[11px]">
                  <Lock className="w-3 h-3 text-slate-400" />
                  256-bit SSL
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 rounded-xl bg-[#0F2942] hover:bg-[#0B3B59] disabled:bg-slate-400 text-white text-sm font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <span className="animate-pulse">Sending OTP...</span>
                ) : (
                  <>
                    <Mail className="w-4 h-4" />
                    <span>Send OTP Code</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                  OTP Code
                </label>
                <div className="flex items-center justify-center gap-2">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <input
                      key={idx}
                      id={`otp-box-${idx}`}
                      type="text"
                      inputMode="numeric"
                      maxLength={1}
                      value={code[idx] ?? ''}
                      onChange={(e) => {
                        const digit = e.target.value.replace(/\D/g, '').slice(-1);
                        const next = code.split('');
                        next[idx] = digit;
                        setCode(next.join('').slice(0, 6));
                        if (digit && idx < 5) {
                          document.getElementById(`otp-box-${idx + 1}`)?.focus();
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Backspace' && !code[idx] && idx > 0) {
                          document.getElementById(`otp-box-${idx - 1}`)?.focus();
                        }
                      }}
                      onPaste={(e) => {
                        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
                        if (pasted) {
                          e.preventDefault();
                          setCode(pasted);
                          const focusIdx = Math.min(pasted.length, 5);
                          document.getElementById(`otp-box-${focusIdx}`)?.focus();
                        }
                      }}
                      className="h-12 w-11 rounded-xl border border-slate-200 bg-slate-50 text-center font-mono text-xl font-bold text-slate-900 focus:border-nsu-teal focus:bg-white focus:outline-none focus:ring-2 focus:ring-nsu-teal dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-950"
                    />
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 mt-1 text-center">
                  Enter the 6-digit code from {`${emailLocalPart.trim().toLowerCase()}@northsouth.edu`}
                </p>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <button
                  type="button"
                  onClick={() => setShowOtpInput(false)}
                  className="text-nsu-teal hover:underline font-medium"
                >
                  Back to email
                </button>
                <span className="flex items-center gap-1 text-slate-400 font-mono text-[11px]">
                  <Lock className="w-3 h-3 text-slate-400" />
                  Secure Verification
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-3 px-4 rounded-xl bg-[#0F2942] hover:bg-[#0B3B59] disabled:bg-slate-400 text-white text-sm font-bold shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                {isLoading ? (
                  <span className="animate-pulse">Verifying...</span>
                ) : (
                  <>
                    <span>Verify & Sign in</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* Pre-Registered Institutional Quick Access (hidden until emblem unlock) */}
          {quickUnlocked && (
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-2.5 text-center">
                Quick Sign-In (Pre-Registered NSU Accounts):
              </div>
              <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickAccountSignIn('student-ratul-session')}
                  className="py-2 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:hover:bg-indigo-500/25 text-indigo-800 dark:text-indigo-200 text-[11px] font-semibold text-left transition-colors cursor-pointer"
                >
                  <div className="font-bold">Jihanur Rahman Ratul</div>
                  <div className="text-[10px] text-indigo-600 dark:text-indigo-300 font-mono">Student &bull; CSE</div>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickAccountSignIn('itn-faculty-session')}
                  className="py-2 px-2.5 rounded-lg bg-teal-50 hover:bg-teal-100 dark:bg-teal-500/15 dark:hover:bg-teal-500/25 text-teal-800 dark:text-teal-200 text-[11px] font-semibold text-left transition-colors cursor-pointer"
                >
                  <div className="font-bold">Intisar Tahmid Naheen</div>
                  <div className="text-[10px] text-teal-600 dark:text-teal-300 font-mono">Faculty [ITN] &bull; ECE</div>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickAccountSignIn('faculty-ece-session')}
                  className="py-2 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-500/15 dark:hover:bg-emerald-500/25 text-emerald-800 dark:text-emerald-200 text-[11px] font-semibold text-left transition-colors cursor-pointer"
                >
                  <div className="font-bold">Dr. Nova Ahmed [NvA]</div>
                  <div className="text-[10px] text-emerald-600 dark:text-emerald-300 font-mono">Faculty &bull; ECE</div>
                </button>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={() => handleQuickAccountSignIn('admin-registrar-session')}
                  className="py-2 px-2.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:hover:bg-rose-500/25 text-rose-800 dark:text-rose-200 text-[11px] font-semibold text-left transition-colors cursor-pointer"
                >
                  <div className="font-bold">NSU Registrar Admin</div>
                  <div className="text-[10px] text-rose-600 dark:text-rose-300 font-mono">IT Admin &bull; Ops</div>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>

      {showAccessModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Unlock Quick Sign-In"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAccessModal(false);
          }}
        >
          <div className="w-full max-w-xs bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-700 p-5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Unlock Quick Sign-In</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-4">
              Enter the access code to reveal pre-registered accounts.
            </p>
            <form onSubmit={handleUnlockQuickAccess} className="space-y-3">
              <input
                autoFocus
                type="password"
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                value={accessCode}
                onChange={(e) => {
                  setAccessCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                  setAccessError(null);
                }}
                placeholder="••••"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-slate-100 text-center font-mono tracking-[0.5em] text-lg focus:outline-none focus:ring-2 focus:ring-nsu-teal"
              />
              {accessError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">{accessError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAccessModal(false);
                    setAccessCode('');
                    setAccessError(null);
                  }}
                  className="px-3 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#0F2942] hover:bg-[#0B3B59] text-white text-xs font-bold cursor-pointer"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
