'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import { api, NsuProgramRegistry } from '@/lib/api';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BrandLogo, NsuSeal } from '@/components/brand/BrandLogo';
import { NsuPorticoBackdrop } from '@/components/brand/NsuPorticoBackdrop';
import { ArrowRight, CheckCircle2, GraduationCap, LogOut, X } from 'lucide-react';

function homeRouteForRole(role: UserRole): string {
  if (role === 'faculty' || role.startsWith('chair_')) return '/faculty/exceptions';
  if (role === 'admin') return '/admin/health';
  return '/student/dashboard';
}

function isValidStudentId(value: string): boolean {
  return /^\d{10}$/.test(value.trim());
}

function getEmailLocalPart(value: string): string {
  return value.trim().replace(/@northsouth\.edu$/i, '').replace(/@.*$/, '').replace(/@/g, '');
}

function CrestCardFrame({ children }: { children: React.ReactNode }) {
  return (
    <div
      data-crest-native
      className="relative z-10 h-[414px] w-[348px] sm:h-[468px] sm:w-[424px] [filter:drop-shadow(0_36px_70px_rgba(0,4,18,0.72))_drop-shadow(0_12px_24px_rgba(0,4,18,0.42))]"
    >
      {/* Frosted Sapphire Glass Layer (Dark Theme only) */}
      <div className="crest-sapphire-glass pointer-events-none absolute inset-[8px_10px] hidden dark:block sm:inset-[10px_12px]" />

      {/* Outer Crest Shell + Embossed Gold Inner Border */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full"
        viewBox="0 0 424 468"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="crestIvoryFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="60%" stopColor="#FAF8F3" />
            <stop offset="100%" stopColor="#F0EBE0" />
          </linearGradient>
          <linearGradient id="crestGoldIvory" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#D4A843" stopOpacity="0.58" />
            <stop offset="60%" stopColor="#C59B27" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#C59B27" stopOpacity="0.65" />
          </linearGradient>
          <linearGradient id="crestGoldSapphire" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#F6DC92" stopOpacity="0.72" />
            <stop offset="55%" stopColor="#E5BE5C" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#F6DC92" stopOpacity="0.6" />
          </linearGradient>
        </defs>

        {/* Light Theme: Ivory Crest */}
        <g className="dark:hidden">
          <path
            d="M36 10 H388 Q412 10 412 34 V254 C412 350 329 419 212 452 C95 419 12 350 12 254 V34 Q12 10 36 10 Z"
            fill="url(#crestIvoryFill)"
            stroke="rgba(255,255,255,0.92)"
            strokeWidth="1.4"
          />
          <path
            d="M42 21 H382 Q401 21 401 40 V252 C401 341 321 407 212 439 C103 407 23 341 23 252 V40 Q23 21 42 21 Z"
            fill="none"
            stroke="url(#crestGoldIvory)"
            strokeWidth="1.25"
          />
        </g>

        {/* Dark Theme: Sapphire Crest */}
        <g className="hidden dark:block">
          <path
            d="M36 10 H388 Q412 10 412 34 V254 C412 350 329 419 212 452 C95 419 12 350 12 254 V34 Q12 10 36 10 Z"
            fill="rgba(8,20,48,0.42)"
            stroke="url(#crestGoldSapphire)"
            strokeWidth="1.5"
          />
          <path
            d="M42 21 H382 Q401 21 401 40 V252 C401 341 321 407 212 439 C103 407 23 341 23 252 V40 Q23 21 42 21 Z"
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="1"
          />
        </g>
      </svg>

      <div className="relative z-10 flex h-full w-full flex-col items-center px-[34px] pb-[66px] pt-[30px] text-center sm:px-[50px] sm:pb-[56px] sm:pt-[38px]">
        {children}
      </div>
    </div>
  );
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
    clearError,
  } = useAuth();

  const [emailLocalPart, setEmailLocalPart] = useState('');
  const [requestId, setRequestId] = useState<string>('');
  const [code, setCode] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [devCodeHint, setDevCodeHint] = useState<string | null>(null);
  const [rememberDevice, setRememberDevice] = useState(true);

  // Hidden Quick Sign-In for local testing: 5 taps on the Mark A crest within 3s, code 1234.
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
        void api
          .getStudentTranscript(session.token)
          .then(({ record }) => {
            if (profileReviewTokenRef.current !== session.token) return;
            if (record.studentId) setProfileStudentId(record.studentId);
            if (record.name) setProfileName(record.name);
          })
          .catch(() => {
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
        ) ?? programRegistry.fallback
      : null;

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
      setLocalError('Enter the 6-digit verification code.');
      return;
    }
    try {
      profileReviewTokenRef.current = null;
      setProfileReviewComplete(false);
      const verifiedSession = await verifyOtp(
        `${emailLocalPart.trim().toLowerCase()}@northsouth.edu`,
        requestId,
        code,
        rememberDevice
      );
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
      setQuickUnlocked(false);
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
      // Manual entry remains available.
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    clearError();

    const studentId = profileStudentId.replace(/\D/g, '').slice(0, 10);
    const name = profileName.trim().replace(/\s+/g, ' ');

    if (!isValidStudentId(studentId)) {
      setProfileError('Enter a valid 10-digit NSU Student ID.');
      return;
    }
    if (name.length < 2) {
      setProfileError('Enter your display name.');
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

  const displayedError = localError || error;

  if (!isReady) {
    return (
      <div className="relative flex min-h-screen w-full items-center justify-center bg-[#020817]">
        <NsuPorticoBackdrop />
        <div className="relative z-10 font-mono text-xs text-slate-300">
          Verifying session…
        </div>
      </div>
    );
  }

  // Authenticated state: Student ID confirmation or active session summary
  if (isLoggedIn && session) {
    const needsStudentProfile =
      session.role === 'student' && !isValidStudentId(session.studentId);

    if (session.role === 'student' && (needsStudentProfile || showProfileForm)) {
      const displayedProfileError = profileError || error;

      return (
        <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#020817] p-4">
          <NsuPorticoBackdrop />

          <div
            data-crest-native
            className="relative z-10 w-full max-w-md rounded-2xl border border-white/80 bg-[#FAF9F6] p-7 shadow-2xl dark:border-[#E5BE5C]/30 dark:bg-[#07132E]/85 dark:backdrop-blur-xl sm:p-8"
          >
            <div className="mb-5 text-center">
              <div className="mx-auto mb-3 inline-flex">
                <BrandLogo size={44} tone="auto" />
              </div>
              <h1 className="font-heading text-xl font-bold tracking-tight text-[#061742] dark:text-slate-50">
                {needsStudentProfile ? 'Complete Student Profile' : 'Confirm Student ID'}
              </h1>
              <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-[#5C6B82] dark:text-slate-300">
                <NsuSeal size={14} tone="auto" />
                <span className="font-mono">{session.email}</span>
              </p>
            </div>

            {displayedProfileError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200">
                {displayedProfileError}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  required
                  maxLength={80}
                  placeholder="e.g. Jihanur Rahman Ratul"
                  className="crest-native w-full rounded-xl border border-[#D4D7DF] bg-white px-3.5 py-2.5 text-sm text-[#061742] outline-none transition focus:border-[#061742] focus:ring-2 focus:ring-[#061742]/10 dark:border-white/15 dark:bg-[#030918]/75 dark:text-slate-50 dark:focus:border-[#E5BE5C]/80 dark:focus:ring-[#E5BE5C]/15"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#475569] dark:text-slate-300">
                  NSU Student ID
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={profileStudentId}
                  onChange={(e) =>
                    setProfileStudentId(e.target.value.replace(/\D/g, '').slice(0, 10))
                  }
                  required
                  maxLength={10}
                  placeholder="2412159042"
                  className="crest-native w-full rounded-xl border border-[#D4D7DF] bg-white px-3.5 py-2.5 font-mono text-sm tracking-widest text-[#061742] outline-none transition focus:border-[#061742] focus:ring-2 focus:ring-[#061742]/10 dark:border-white/15 dark:bg-[#030918]/75 dark:text-slate-50 dark:focus:border-[#E5BE5C]/80 dark:focus:ring-[#E5BE5C]/15"
                />
                {detectedProgram && (
                  <div
                    title={detectedProgram.name}
                    className="mt-2 flex items-center gap-1.5 rounded-lg border border-[#C59B27]/30 bg-[#C59B27]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#061742] dark:border-[#E5BE5C]/30 dark:bg-[#E5BE5C]/10 dark:text-[#F6DC92]"
                  >
                    <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[#C59B27] dark:text-[#E5BE5C]" />
                    <span className="whitespace-nowrap">
                      {detectedProgram.code} &bull; {detectedProgram.requiredCredits} Cr
                    </span>
                    <span className="truncate font-normal opacity-80">{detectedProgram.name}</span>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={profileSaving || isLoading}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#061742] px-4 py-3 font-heading text-sm font-semibold text-white transition hover:bg-[#0C2560] disabled:opacity-60 dark:bg-[#F6F3EB] dark:text-[#061742] dark:hover:bg-white"
              >
                {profileSaving || isLoading ? (
                  <span>Saving…</span>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Continue to Dashboard</span>
                  </>
                )}
              </button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs">
              {!needsStudentProfile ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileForm(false);
                    setProfileError(null);
                  }}
                  className="cursor-pointer font-medium text-[#5C6B82] hover:text-[#061742] dark:text-slate-300 dark:hover:text-white"
                >
                  Cancel
                </button>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-slate-400">
                  <NsuSeal size={13} tone="auto" />
                  <span>North South University</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex cursor-pointer items-center gap-1 font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-300 dark:hover:text-rose-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </div>
          </div>
        </main>
      );
    }

    return (
      <main className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#020817] p-4">
        <NsuPorticoBackdrop />

        <div
          data-crest-native
          className="relative z-10 w-full max-w-md rounded-2xl border border-white/80 bg-[#FAF9F6] p-8 text-center shadow-2xl dark:border-[#E5BE5C]/30 dark:bg-[#07132E]/85 dark:backdrop-blur-xl"
        >
          <div className="mx-auto mb-3 inline-flex">
            <BrandLogo size={48} tone="auto" />
          </div>
          <h1 className="font-heading text-xl font-bold text-[#061742] dark:text-slate-50">
            Signed in
          </h1>
          <p className="mt-1 font-mono text-xs text-[#5C6B82] dark:text-slate-300">
            {session.email}
          </p>
          <div className="mt-3 inline-block rounded-full border border-[#C59B27]/35 bg-[#C59B27]/10 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#061742] dark:border-[#E5BE5C]/35 dark:bg-[#E5BE5C]/10 dark:text-[#F6DC92]">
            {session.role}
          </div>
          {session.role === 'student' && (
            <p className="mt-2 font-mono text-xs text-[#5C6B82] dark:text-slate-400">
              ID: {session.studentId}
            </p>
          )}
          <div className="mt-6 space-y-2.5">
            <button
              type="button"
              onClick={() => router.push(homeRouteForRole(session.role))}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#061742] px-4 py-3 font-heading text-sm font-semibold text-white transition hover:bg-[#0C2560] dark:bg-[#F6F3EB] dark:text-[#061742] dark:hover:bg-white"
            >
              <span>Open Portal</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            {session.role === 'student' && (
              <button
                type="button"
                onClick={handleOpenProfileEditor}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#D4D7DF] bg-white px-4 py-2.5 text-sm font-medium text-[#061742] transition hover:bg-slate-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-100 dark:hover:bg-white/10"
              >
                Edit Student Profile
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-medium text-[#5C6B82] transition hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="relative flex min-h-screen w-full items-start justify-center overflow-hidden bg-[#020817] pt-[66px] sm:pt-[24px]">
      <NsuPorticoBackdrop />
      <ThemeToggle tone="dark" className="fixed right-4 top-4 z-50" />

      <CrestCardFrame>
        {/* Approved Mark A Crest Logo (5 taps unlock Quick Sign-In for local testing) */}
        <button
          type="button"
          onClick={handleEmblemTap}
          aria-label="SmartAdvisor NSU emblem"
          className="mb-[9px] shrink-0 cursor-pointer rounded-xl p-0.5 transition-transform active:scale-95 sm:mb-[12px]"
        >
          <BrandLogo size={46} tone="auto" className="h-[38px] w-[38px] sm:h-[48px] sm:w-[48px]" />
        </button>

        {!showOtpInput ? (
          <div className="flex w-full flex-col items-center">
            <h1 className="font-heading text-[21px] font-bold leading-[1.08] tracking-[-0.028em] text-[#061742] dark:text-slate-50 sm:text-[25px]">
              SmartAdvisor
            </h1>
            <p className="mb-[16px] mt-[5px] inline-flex items-center gap-1.5 text-[11px] font-medium tracking-[0.015em] text-[#5C6B82] dark:text-slate-200/70 sm:mb-[22px] sm:text-[12.5px]">
              <NsuSeal size={20} tone="auto" className="h-[18px] w-auto sm:h-[20px]" />
              <span>North South University</span>
            </p>

            <form onSubmit={handleRequestOtp} className="w-full max-w-[272px] sm:max-w-[318px]">
              {displayedError && (
                <div
                  role="alert"
                  className="mb-2.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-left text-[11px] font-medium text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  {displayedError}
                </div>
              )}

              <div className="flex overflow-hidden rounded-[11px] border border-[#D4D7DF] bg-white shadow-[0_1px_2px_rgba(6,23,66,0.04)] transition focus-within:border-[#061742] focus-within:ring-[3px] focus-within:ring-[#061742]/10 dark:border-white/15 dark:bg-[#030918]/75 dark:focus-within:border-[#E5BE5C]/80 dark:focus-within:ring-[#E5BE5C]/15">
                <input
                  type="text"
                  value={emailLocalPart}
                  onChange={(e) => setEmailLocalPart(getEmailLocalPart(e.target.value))}
                  required
                  autoComplete="username"
                  placeholder="first.last"
                  aria-label="NSU email username"
                  className="crest-native min-w-0 flex-1 border-0 bg-transparent px-[10px] py-[10.5px] text-[13px] text-[#061742] outline-none placeholder:text-[#94A3B8] dark:text-slate-50 dark:placeholder:text-slate-400/45 sm:px-[12px] sm:py-[12.5px] sm:text-[14px]"
                />
                <span className="flex shrink-0 items-center whitespace-nowrap border-l border-[#E4E2D9] bg-[#F3F2ED] px-[9px] font-mono text-[10px] text-[#475569] dark:border-white/10 dark:bg-white/5 dark:text-slate-200/70 sm:px-[12px] sm:text-[11.5px]">
                  @northsouth.edu
                </span>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="mt-[12px] w-full cursor-pointer rounded-[11px] bg-[#061742] px-[14px] py-[11px] font-heading text-[13.5px] font-semibold text-white transition hover:bg-[#0C2560] disabled:opacity-60 dark:bg-[#F6F3EB] dark:text-[#061742] dark:hover:bg-white sm:px-[18px] sm:py-[13px] sm:text-[14px]"
              >
                {isLoading ? 'Sending…' : 'Continue  →'}
              </button>

              <label className="mt-[12px] inline-flex cursor-pointer items-center gap-[7px] text-[11.5px] text-[#5C6B82] dark:text-slate-200/65 sm:mt-[16px] sm:text-[12px]">
                <input
                  type="checkbox"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                  className="h-[14px] w-[14px] cursor-pointer accent-[#061742] dark:accent-[#E5BE5C]"
                />
                <span>Keep me signed in</span>
              </label>
            </form>
          </div>
        ) : (
          <div className="flex w-full flex-col items-center">
            <h1 className="font-heading text-[21px] font-bold leading-[1.08] tracking-[-0.028em] text-[#061742] dark:text-slate-50 sm:text-[24px]">
              Enter code
            </h1>
            <p className="mb-[14px] mt-[5px] max-w-[260px] truncate font-mono text-[11px] text-[#5C6B82] dark:text-slate-200/70 sm:mb-[18px] sm:text-[12px]">
              {`${emailLocalPart.trim().toLowerCase()}@northsouth.edu`}
            </p>

            <form onSubmit={handleVerifyOtp} className="w-full max-w-[272px] sm:max-w-[318px]">
              {displayedError && (
                <div
                  role="alert"
                  className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-left text-[11px] font-medium text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-200"
                >
                  {displayedError}
                </div>
              )}

              {devCodeHint && (
                <div className="mb-2 flex items-center justify-between rounded-lg border border-[#C59B27]/35 bg-[#C59B27]/10 px-2.5 py-1 font-mono text-[11px] text-[#061742] dark:border-[#E5BE5C]/35 dark:bg-[#E5BE5C]/10 dark:text-[#F6DC92]">
                  <span>Code: <strong>{devCodeHint}</strong></span>
                  <button
                    type="button"
                    onClick={() => setCode(devCodeHint)}
                    className="cursor-pointer font-semibold underline"
                  >
                    Fill
                  </button>
                </div>
              )}

              <input
                type="text"
                inputMode="numeric"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                required
                maxLength={6}
                placeholder="000000"
                aria-label="6-digit verification code"
                className="crest-native w-full rounded-[11px] border border-[#D4D7DF] bg-white px-4 py-[10.5px] text-center font-mono text-[20px] font-semibold tracking-[0.42em] text-[#061742] outline-none transition focus:border-[#061742] focus:ring-[3px] focus:ring-[#061742]/10 dark:border-white/15 dark:bg-[#030918]/75 dark:text-slate-50 dark:focus:border-[#E5BE5C]/80 dark:focus:ring-[#E5BE5C]/15"
              />

              <button
                type="submit"
                disabled={isLoading}
                className="mt-[12px] w-full cursor-pointer rounded-[11px] bg-[#061742] px-[14px] py-[11px] font-heading text-[13.5px] font-semibold text-white transition hover:bg-[#0C2560] disabled:opacity-60 dark:bg-[#F6F3EB] dark:text-[#061742] dark:hover:bg-white sm:py-[13px] sm:text-[14px]"
              >
                {isLoading ? 'Verifying…' : 'Verify  →'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setShowOtpInput(false);
                  setLocalError(null);
                  clearError();
                }}
                className="mt-[12px] inline-block cursor-pointer text-[12px] text-[#5C6B82] hover:text-[#061742] hover:underline dark:text-[#E5BE5C] dark:hover:text-[#F6DC92]"
              >
                ← Back
              </button>
            </form>
          </div>
        )}

        {/* Quiet English institutional caption nested cleanly inside lower crest taper */}
        <div className="mt-auto flex flex-col items-center gap-[5px] pt-[4px] sm:gap-[7px] sm:pt-[8px]">
          <span className="h-px w-7 bg-gradient-to-r from-transparent via-[#C59B27]/80 to-transparent dark:via-[#E5BE5C]/85" />
          <span className="font-mono text-[9.5px] font-medium uppercase tracking-[0.16em] text-[#64748B] dark:text-slate-300/65 sm:text-[10px]">
            Academic Advising
          </span>
        </div>
      </CrestCardFrame>

      {/* Access Code Modal (5-tap crest unlock for local testing) */}
      {showAccessModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Unlock Quick Sign-In"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowAccessModal(false);
          }}
        >
          <div
            data-crest-native
            className="w-full max-w-xs rounded-2xl border border-[#E2DFD7] bg-[#FAF9F6] p-5 shadow-2xl dark:border-[#E5BE5C]/30 dark:bg-[#07132E]"
          >
            <h2 className="font-heading text-sm font-bold text-[#061742] dark:text-slate-50">
              Unlock Quick Sign-In
            </h2>
            <p className="mb-4 mt-1 text-xs text-[#5C6B82] dark:text-slate-300">
              Enter the local testing access code.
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
                className="crest-native w-full rounded-xl border border-[#D4D7DF] bg-white px-3 py-2 text-center font-mono text-lg tracking-[0.5em] text-[#061742] outline-none focus:border-[#061742] dark:border-white/15 dark:bg-[#030918]/80 dark:text-slate-50 dark:focus:border-[#E5BE5C]"
              />
              {accessError && (
                <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                  {accessError}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAccessModal(false);
                    setAccessCode('');
                    setAccessError(null);
                  }}
                  className="cursor-pointer rounded-lg px-3 py-2 text-xs font-semibold text-[#5C6B82] hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="cursor-pointer rounded-lg bg-[#061742] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0C2560] dark:bg-[#F6F3EB] dark:text-[#061742]"
                >
                  Unlock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Sign-In Modal (keeps the shield card pure & minimal) */}
      {quickUnlocked && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Quick Sign-In accounts"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setQuickUnlocked(false);
          }}
        >
          <div
            data-crest-native
            className="w-full max-w-sm rounded-2xl border border-[#E2DFD7] bg-[#FAF9F6] p-5 shadow-2xl dark:border-[#E5BE5C]/30 dark:bg-[#07132E]"
          >
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <NsuSeal size={15} tone="auto" />
                <span className="font-heading text-xs font-bold uppercase tracking-wider text-[#061742] dark:text-slate-100">
                  Quick Sign-In (Pre-Registered NSU Accounts):
                </span>
              </div>
              <button
                type="button"
                onClick={() => setQuickUnlocked(false)}
                aria-label="Close Quick Sign-In"
                className="cursor-pointer rounded-lg p-1 text-[#5C6B82] hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickAccountSignIn('student-ratul-session')}
                className="cursor-pointer rounded-xl border border-indigo-200/80 bg-indigo-50 px-3 py-2.5 text-left text-[11px] font-semibold text-indigo-900 transition hover:bg-indigo-100 dark:border-indigo-400/25 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
              >
                <div className="font-bold">Jihanur Rahman Ratul</div>
                <div className="font-mono text-[10px] opacity-80">Student &bull; CSE</div>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickAccountSignIn('itn-faculty-session')}
                className="cursor-pointer rounded-xl border border-teal-200/80 bg-teal-50 px-3 py-2.5 text-left text-[11px] font-semibold text-teal-900 transition hover:bg-teal-100 dark:border-teal-400/25 dark:bg-teal-500/15 dark:text-teal-200 dark:hover:bg-teal-500/25"
              >
                <div className="font-bold">Intisar Tahmid Naheen</div>
                <div className="font-mono text-[10px] opacity-80">Chair [ITN] &bull; ECE</div>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickAccountSignIn('faculty-ece-session')}
                className="cursor-pointer rounded-xl border border-emerald-200/80 bg-emerald-50 px-3 py-2.5 text-left text-[11px] font-semibold text-emerald-900 transition hover:bg-emerald-100 dark:border-emerald-400/25 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
              >
                <div className="font-bold">Dr. Nova Ahmed [NvA]</div>
                <div className="font-mono text-[10px] opacity-80">Faculty &bull; ECE</div>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => handleQuickAccountSignIn('admin-registrar-session')}
                className="cursor-pointer rounded-xl border border-rose-200/80 bg-rose-50 px-3 py-2.5 text-left text-[11px] font-semibold text-rose-900 transition hover:bg-rose-100 dark:border-rose-400/25 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
              >
                <div className="font-bold">NSU Registrar Admin</div>
                <div className="font-mono text-[10px] opacity-80">IT Admin &bull; Ops</div>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
