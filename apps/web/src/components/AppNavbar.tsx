'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useMobileNav } from '@/components/MobileNavContext';
import { ThemeToggle } from '@/components/ThemeToggle';
import {
  GraduationCap,
  Users,
  Activity,
  LogOut,
  CalendarDays,
  BookOpen,
  FileCheck2,
  Sliders,
  Flame,
  Menu
} from 'lucide-react';

const ROLE_LINKS: Record<
  'student' | 'faculty' | 'admin',
  { label: string; href: string; icon: React.ComponentType<{ className?: string }> }[]
> = {
  student: [
    { label: 'Course Radar', href: '/student/dashboard', icon: BookOpen },
    { label: 'Weekly Schedule', href: '/student/schedule', icon: CalendarDays }
  ],
  faculty: [
    { label: 'Exceptions Queue', href: '/faculty/exceptions', icon: FileCheck2 },
    { label: 'My Courses & Capacity', href: '/faculty/courses', icon: BookOpen },
    { label: 'Bypass Rules', href: '/faculty/rules', icon: Sliders }
  ],
  admin: [
    { label: 'System Health', href: '/admin/health', icon: Activity },
    { label: 'Seat Escalations', href: '/admin/escalations', icon: Flame }
  ]
};

export function AppNavbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { session, isLoggedIn, logout } = useAuth();
  const { dataSource, sseConnected } = useSmartAdvisor();
  const { toggleMobileSidebar } = useMobileNav();

  const isAuthPage = pathname === '/' || pathname === '/login';
  if (isAuthPage && !isLoggedIn) {
    return null;
  }

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  const role = session?.role;
  const links = role ? ROLE_LINKS[role] : [];
  const sidebarKind = role === 'student' ? 'student' : role === 'admin' ? 'admin' : null;

  return (
    <header className="bg-nsu-navy text-white text-xs border-b border-slate-700/80 sticky top-0 z-50 shadow-sm dark:border-slate-800">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 h-11 flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-2 sm:gap-4 min-w-0">
          {sidebarKind && (
            <button
              type="button"
              onClick={() => toggleMobileSidebar(sidebarKind)}
              className="lg:hidden inline-flex items-center justify-center w-8 h-8 -ml-1 rounded-lg bg-slate-800/70 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors shrink-0 cursor-pointer"
              aria-label={`Open ${role} navigation menu`}
            >
              <Menu className="w-4 h-4" />
            </button>
          )}

          <Link
            href={
              role === 'faculty'
                ? '/faculty/exceptions'
                : role === 'admin'
                ? '/admin/health'
                : role === 'student'
                ? '/student/dashboard'
                : '/'
            }
            className="flex items-center gap-2 font-bold tracking-tight text-white hover:text-teal-200 transition-colors shrink-0 min-w-0"
          >
            <div className="w-5 h-5 rounded bg-nsu-teal flex items-center justify-center text-white font-black text-xs shadow-sm shrink-0">
              S
            </div>
            <span className="font-heading font-semibold truncate max-w-[130px] sm:max-w-none">SmartAdvisor NSU</span>
          </Link>

          {links.length > 0 && (
            <>
              <span className="text-slate-600 hidden md:inline">|</span>
              <nav className="hidden md:flex items-center gap-1 shrink-0">
                {links.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium transition-all flex items-center gap-1.5 whitespace-nowrap ${
                        active
                          ? 'bg-nsu-teal text-white shadow-sm font-semibold'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
          <div
            className={`hidden md:flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-mono ${
              dataSource === 'live'
                ? 'bg-emerald-950/60 border-emerald-700/70 text-emerald-300'
                : 'bg-amber-950/50 border-amber-700/70 text-amber-300'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                sseConnected ? 'bg-emerald-400 animate-pulse' : dataSource === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span>{sseConnected ? 'SSE LIVE' : dataSource === 'live' ? 'API LIVE' : 'OFFLINE'}</span>
          </div>

          <ThemeToggle tone="dark" />

          {session && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-200">
                {role === 'faculty' ? (
                  <Users className="w-3 h-3 text-teal-400" />
                ) : role === 'admin' ? (
                  <Activity className="w-3 h-3 text-rose-400" />
                ) : (
                  <GraduationCap className="w-3 h-3 text-indigo-400" />
                )}
                <span className="truncate max-w-[180px]">{session.email}</span>
              </span>

              <button
                type="button"
                onClick={handleLogout}
                className="px-2 sm:px-2.5 py-1 rounded-md bg-slate-800 hover:bg-rose-600 text-slate-200 hover:text-white border border-slate-700 hover:border-rose-500 text-xs font-medium transition-colors flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
