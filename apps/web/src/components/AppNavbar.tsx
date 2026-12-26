'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useMobileNav } from '@/components/MobileNavContext';
import { ThemeToggle } from '@/components/ThemeToggle';
import { BrandLogo } from '@/components/brand/BrandLogo';
import {
  isAnimatedPortalRoute,
  resolveDashboardVariant,
} from '@/lib/dashboard-variant';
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
  Menu,
  Bell,
  X,
  RotateCcw,
  CheckCheck,
  Trash2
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
  const searchParams = useSearchParams();
  const { session, isLoggedIn, logout } = useAuth();
  const {
    notifications,
    unreadNotificationCount,
    markNotificationsRead,
    dismissNotification,
    clearNotifications,
    removedCourses,
    restoreSection
  } = useSmartAdvisor();
  const { toggleMobileSidebar } = useMobileNav();
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  useEffect(() => {
    if (!notificationsOpen) return;
    markNotificationsRead();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setNotificationsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notificationsOpen, markNotificationsRead]);

  useEffect(() => {
    if (!isLoggedIn) setNotificationsOpen(false);
  }, [isLoggedIn]);

  const isAuthPage = pathname === '/' || pathname === '/login';
  if (isAuthPage && !isLoggedIn) {
    return null;
  }

  // Hide legacy navbar on all Animated Crest portal routes unless viewing Classic
  const activeDashboardView = resolveDashboardVariant(searchParams);
  if (isAnimatedPortalRoute(pathname) && activeDashboardView !== 'classic') {
    return null;
  }

  const isExplicitClassicView = searchParams.get('view') === 'classic';
  const withClassicView = (href: string) =>
    isExplicitClassicView ? `${href}?view=classic` : href;

  const handleLogout = () => {
    logout();
    router.replace('/login');
  };

  const role = session?.role;
  const roleGroup: keyof typeof ROLE_LINKS | undefined = !role
    ? undefined
    : role === 'admin'
      ? 'admin'
      : role === 'student'
        ? 'student'
        : 'faculty';
  const links = roleGroup ? ROLE_LINKS[roleGroup] : [];
  const sidebarKind = roleGroup === 'student' ? 'student' : roleGroup === 'admin' ? 'admin' : null;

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
              roleGroup === 'faculty'
                ? withClassicView('/faculty/exceptions')
                : roleGroup === 'admin'
                ? withClassicView('/admin/health')
                : roleGroup === 'student'
                ? withClassicView('/student/dashboard')
                : '/'
            }
            className="flex items-center gap-2 font-bold tracking-tight text-white hover:text-teal-200 transition-colors shrink-0 min-w-0"
          >
            <BrandLogo size={24} tone="light" />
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
                      href={withClassicView(item.href)}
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
          {session && (
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              className="relative inline-flex items-center justify-center w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors cursor-pointer"
              aria-label={`Open notifications${unreadNotificationCount > 0 ? ` (${unreadNotificationCount} unread)` : ''}`}
              title="Notifications"
            >
              <Bell className="w-4 h-4" />
              {unreadNotificationCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center border border-nsu-navy">
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>
          )}

          <ThemeToggle tone="dark" />

          {session && (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-800 border border-slate-700 text-[11px] font-mono text-slate-200">
                {roleGroup === 'faculty' ? (
                  <Users className="w-3 h-3 text-teal-400" />
                ) : roleGroup === 'admin' ? (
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

      {/* Notification Bell Drawer: alerts + removed/un-staged course history */}
      {notificationsOpen && (
        <div className="fixed inset-0 z-[80]">
          <div
            className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setNotificationsOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Notifications and removed courses"
            className="absolute inset-y-0 right-0 w-80 max-w-[90vw] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-nsu-teal" />
                <span className="font-bold text-xs text-slate-900 dark:text-slate-100">
                  Notifications &amp; Alerts
                </span>
              </div>
              <div className="flex items-center gap-1">
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearNotifications}
                    className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    aria-label="Clear alerts"
                    title="Clear alerts"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setNotificationsOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
                  aria-label="Close notifications"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Removed / un-staged course history with 1-click restore */}
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Removed / Un-staged Courses ({removedCourses.length})
                  </span>
                </div>
                {removedCourses.length === 0 ? (
                  <p className="px-1 text-[11px] text-slate-400">
                    No removed courses yet. Un-staged sections appear here for one-click restore.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {removedCourses.map((entry) => {
                      const label = `${entry.courseCode}.${entry.sectionNumber}`;
                      return (
                        <div
                          key={entry.sectionId}
                          className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/70 dark:bg-amber-500/10 p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                                {label}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {entry.courseTitle ?? entry.courseCode}
                                {entry.timeSlot ? ` • ${entry.days ?? ''} ${entry.timeSlot}` : ''}
                              </div>
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                Removed at {entry.removedAt}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => restoreSection(entry.sectionId)}
                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold transition-colors cursor-pointer"
                              aria-label={`Restore ${label}`}
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Alert log */}
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Alert &amp; Action Log ({notifications.length})
                  </span>
                  {notifications.some((item) => !item.read) && (
                    <button
                      type="button"
                      onClick={markNotificationsRead}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-nsu-teal hover:underline cursor-pointer"
                    >
                      <CheckCheck className="w-3 h-3" />
                      Mark all read
                    </button>
                  )}
                </div>
                {notifications.length === 0 ? (
                  <p className="px-1 text-[11px] text-slate-400">
                    No notifications right now.
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {notifications.map((item) => {
                      const tone =
                        item.type === 'removed'
                          ? 'border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/10'
                          : item.type === 'restored' || item.type === 'success'
                          ? 'border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10'
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60';
                      return (
                        <div key={item.id} className={`rounded-xl border p-2.5 ${tone}`}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-900 dark:text-slate-100">
                              {item.title}
                            </span>
                            <span className="flex items-center gap-1.5 shrink-0">
                              {!item.read && (
                                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                              )}
                              <button
                                type="button"
                                onClick={() => dismissNotification(item.id)}
                                aria-label={`Dismiss notification: ${item.title}`}
                                title="Dismiss notification"
                                className="p-0.5 rounded hover:bg-white/70 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                            {item.message}
                          </p>
                          <div className="text-[10px] text-slate-400 mt-1 font-mono">
                            {item.timestamp}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}
