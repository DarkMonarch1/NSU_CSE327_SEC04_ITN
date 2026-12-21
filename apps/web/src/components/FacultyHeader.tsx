'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  Users,
  FileCheck2,
  BookOpen,
  Sliders,
  Menu,
  X
} from 'lucide-react';

export function FacultyHeader() {
  const pathname = usePathname();
  const { exceptions, seatRequestRevision } = useSmartAdvisor();
  const { session } = useAuth();
  const [pendingSeatRequests, setPendingSeatRequests] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const isItn = session?.email?.trim().toLowerCase() === 'intisar.naheen@northsouth.edu';
  const isChairman = session?.role.startsWith('chair_') === true;
  const facultyName = isItn
    ? 'Intisar Tahmid Naheen [ITN]'
    : session?.name ?? (isChairman ? 'Department Chairman' : 'Faculty Member');
  const facultyTitle = isChairman
    ? isItn
      ? 'Dept. of ECE • Chairman & Course Supervisor [ITN]'
      : `Chairman • Dept. ${session?.role.replace('chair_', '').toUpperCase()}`
    : isItn
      ? 'Dept. of ECE • Course Supervisor (ITN)'
      : 'Faculty Portal';
  const facultyInitials = isItn ? 'ITN' : 'NvA';

  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    if (!isItn || !session?.token) {
      setPendingSeatRequests(0);
      return;
    }
    let cancelled = false;
    api
      .listFacultySeatRequests(session.token, { status: 'pending' })
      .then((res) => {
        if (!cancelled) setPendingSeatRequests(res.requests?.length ?? 0);
      })
      .catch(() => {
        if (!cancelled) setPendingSeatRequests(0);
      });
    return () => {
      cancelled = true;
    };
  }, [isItn, session?.token, seatRequestRevision]);

  const pendingCount = exceptions.filter((e) => e.status === 'pending').length;

  const tabs = [
    { label: 'Exceptions Queue', href: '/faculty/exceptions', icon: FileCheck2, badge: `${pendingCount}` },
    {
      label: 'My Courses & Capacity',
      href: '/faculty/courses',
      icon: BookOpen,
      badge: isItn && pendingSeatRequests > 0 ? `${pendingSeatRequests} seat req` : undefined
    },
    { label: 'Standing Bypass Rules', href: '/faculty/rules', icon: Sliders },
  ];

  return (
    <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-11 z-40">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="h-16 flex items-center justify-between gap-3">
          {/* Left Title & Status */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
              aria-label="Open faculty navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="p-2 bg-nsu-teal text-white rounded-xl shadow-sm shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-black text-sm sm:text-base tracking-tight text-slate-900 dark:text-slate-100 truncate">
                  NSU FACULTY PORTAL
                </span>
                <span className="hidden sm:inline-flex text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 items-center gap-1 whitespace-nowrap">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  RDS Faculty Node 02 Connected
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400 truncate">
                Department of Electrical &amp; Computer Engineering
              </p>
            </div>
          </div>

          {/* Right Faculty Profile */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="text-right hidden sm:block">
              <div className="font-bold text-xs text-slate-900 dark:text-slate-100">{facultyName}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">{facultyTitle}</div>
            </div>
            <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-700 text-white font-bold text-xs flex items-center justify-center shadow-sm">
              {facultyInitials}
            </div>
          </div>
        </div>

        {/* Navigation Tabs (desktop) */}
        <div className="hidden lg:flex items-center space-x-1 border-t border-slate-100 dark:border-slate-800 overflow-x-auto">
          {tabs.map((tab) => {
            const isActive = pathname === tab.href;
            const Icon = tab.icon;
            return (
              <Link
                key={tab.label}
                href={tab.href}
                className={`py-3 px-3.5 text-xs font-semibold border-b-2 flex items-center gap-2 transition-all whitespace-nowrap ${
                  isActive
                    ? 'border-nsu-teal text-nsu-teal font-bold dark:text-teal-300 dark:border-teal-400'
                    : 'border-transparent text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:border-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{tab.label}</span>
                {tab.badge && (
                  <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                    {tab.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      </div>

      {/* Mobile slide-over faculty navigation (below lg) */}
      {mobileNavOpen && (
        <div className="lg:hidden">
          <div
            className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Faculty navigation"
            className="fixed inset-y-0 right-0 z-[70] w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-y-auto"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-mono font-bold text-xs text-slate-900 dark:text-slate-100">Faculty Navigation</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
                aria-label="Close faculty navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="p-3 space-y-1">
              {tabs.map((tab) => {
                const isActive = pathname === tab.href;
                const Icon = tab.icon;
                return (
                  <Link
                    key={tab.label}
                    href={tab.href}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-semibold transition-all ${
                      isActive
                        ? 'bg-nsu-teal/10 text-nsu-teal dark:bg-teal-500/15 dark:text-teal-300 font-bold'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {tab.label}
                    </span>
                    {tab.badge && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded-full font-bold bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                        {tab.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
          </aside>
        </div>
      )}
    </header>
  );
}
