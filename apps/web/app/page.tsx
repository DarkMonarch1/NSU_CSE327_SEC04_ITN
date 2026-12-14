'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { UserRole } from '@/types';
import { useAuth } from '@/hooks/useAuth';
import {
  GraduationCap,
  Users,
  ShieldCheck,
  Zap,
  Lock,
  ArrowRight,
  Sparkles,
  Server,
  Activity,
  Layers,
  CheckCircle2,
  ExternalLink,
  Mail,
  Code,
  LogOut
} from 'lucide-react';

export default function LoginPage() {
  const router = useRouter();
  const { setRole } = useSmartAdvisor();
  const { session, isLoading, error, requestOtp, verifyOtp, logout, isLoggedIn } = useAuth();

  const [activeTab, setActiveTab] = useState<UserRole>('student');
  const [email, setEmail] = useState('2412159042@northsouth.edu');
  const [requestId, setRequestId] = useState<string>('');
  const [code, setCode] = useState('');
  const [showOtpInput, setShowOtpInput] = useState(false);
  const [demoCode, setDemoCode] = useState<string>('');

  // Handle demo code if available
  useEffect(() => {
    if (demoCode && requestId) {
      verifyOtp(email, requestId, demoCode).catch(() => {});
    }
  }, [demoCode, requestId, email, verifyOtp]);

  const handleRoleTabChange = (role: UserRole) => {
    setActiveTab(role);
    if (role === 'student') {
      setEmail('2412159042@northsouth.edu');
    } else if (role === 'faculty') {
      setEmail('nova.ahmed@northsouth.edu');
    } else if (role === 'admin') {
      setEmail('admin.itops@northsouth.edu');
    }
    setCode('');
    setShowOtpInput(false);
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.includes('@northsouth.edu')) {
      alert('Please use your @northsouth.edu institutional email address.');
      return;
    }
    try {
      const rid = await requestOtp(email);
      setRequestId(rid);
      setShowOtpInput(true);
      setDemoCode('');
    } catch (err) {
      console.error('OTP request failed:', err);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.length !== 6) {
      alert('Please enter the 6-digit OTP code.');
      return;
    }
    try {
      await verifyOtp(email, requestId, code);
      // After successful auth, redirect based on role
      if (activeTab === 'student') {
        router.push('/student/dashboard');
      } else if (activeTab === 'faculty') {
        router.push('/faculty/exceptions');
      } else {
        router.push('/admin/health');
      }
    } catch (err) {
      console.error('OTP verification failed:', err);
    }
  };

  const quickDemoLogin = async (role: UserRole, targetRoute: string) => {
    setActiveTab(role);
    const demoEmail = role === 'student' ? '2412159042@northsouth.edu' : 
                     role === 'faculty' ? 'nova.ahmed@northsouth.edu' : 'admin.itops@northsouth.edu';
    setEmail(demoEmail);
    setCode('');
    setShowOtpInput(false);
    
    // Request and verify demo OTP
    try {
      const rid = await requestOtp(demoEmail);
      setRequestId(rid);
      // Demo code is printed to console in OTP sender
      const demo = prompt(`Demo OTP Code (check console):`);
      if (demo) {
        setDemoCode(demo);
        await verifyOtp(demoEmail, rid, demo);
        router.push(targetRoute);
      }
    } catch (err) {
      console.error('Demo login failed:', err);
    }
  };

  const handleLogout = () => {
    logout();
    router.push('/');
  };

  // If already logged in, show welcome message
  if (isLoggedIn && session) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl shadow-xl border border-slate-200/90 p-8">
          <div className="text-center">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Welcome Back!</h2>
            <p className="text-slate-600 mb-6">
              You&apos;re logged in as <span className="font-mono font-semibold">{session.email}</span>
            </p>
            <p className="text-xs text-slate-400 mb-6">
              Session expires: {new Date(session.expiresAt).toLocaleString()}
            </p>
            <button
              onClick={handleLogout}
              className="w-full py-3 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold transition-colors flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-2.75rem)] flex flex-col lg:flex-row bg-slate-50 selection:bg-teal-500 selection:text-white">
      {/* Left Dark Navy Hero Panel */}
      <div className="lg:w-1/2 bg-[#0F2942] text-white p-8 sm:p-12 lg:p-16 flex flex-col justify-between relative overflow-hidden">
        {/* Subtle decorative glow */}
        <div className="absolute top-0 right-0 -mr-24 -mt-24 w-96 h-96 rounded-full bg-teal-500/10 blur-3xl pointer-events-none"></div>
        <div className="absolute bottom-0 left-0 -ml-24 -mb-24 w-96 h-96 rounded-full bg-indigo-500/10 blur-3xl pointer-events-none"></div>

        <div>
          {/* Top Status Pill */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs text-teal-300 font-mono tracking-wide mb-8">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            RDS GATEWAY LIVE &bull; NSU Official &bull; Bashundhara Campus
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white mb-4 leading-tight">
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
            <strong>Course:</strong> CSE 327 Sec 04 (Software Engineering) &bull; <strong>Supervisor:</strong> Intisar
            Tahmeed Sir [ITN]
          </div>
        </div>
      </div>

      {/* Right Authentication Card */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200/90 p-8 sm:p-10">
          {/* Header & Registration Phase Badge */}
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-xl font-bold text-slate-900 tracking-tight">
                {showOtpInput ? 'Enter OTP Code' : 'Portal Gateway'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {showOtpInput 
                  ? 'We sent a 6-digit code to your NSU email' 
                  : 'Select role and authenticate'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              Phase 2 Registration Slot: Open
            </span>
          </div>

          {/* Show error message */}
          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
              {error}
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
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white transition-all"
                    placeholder="2412159042@northsouth.edu"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Only @northsouth.edu addresses are accepted
                </p>
              </div>

              <div className="flex items-center justify-between text-xs pt-1">
                <label className="flex items-center gap-2 cursor-pointer text-slate-600">
                  <input
                    type="checkbox"
                    defaultChecked={true}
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
                <div className="relative">
                  <div className="absolute left-3 top-2.5 text-slate-400">
                    <Code className="w-4 h-4" />
                  </div>
                  <input
                    type="text"
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    required
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-2xl font-mono text-center focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white transition-all tracking-widest"
                    placeholder="000000"
                    maxLength={6}
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1 text-center">
                  Enter the 6-digit code from {email}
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

          {/* NSU Google Workspace SSO */}
          <div className="mt-5">
            <button
              type="button"
              onClick={() => quickDemoLogin(activeTab, '/')}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>NSU Google Workspace (@northsouth.edu)</span>
            </button>
          </div>

          {/* 1-Click Fast Track Demo Links */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider mb-2 text-center">
              1-Click Fast Track Presentation Access:
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickDemoLogin('student', '/student/dashboard')}
                className="py-1.5 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-semibold text-center transition-colors"
              >
                Rahim Ahmed
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin('faculty', '/faculty/exceptions')}
                className="py-1.5 px-2 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 text-[11px] font-semibold text-center transition-colors"
              >
                Dr. Nova Ahmed
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin('admin', '/admin/health')}
                className="py-1.5 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold text-center transition-colors"
              >
                IT Operations
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
