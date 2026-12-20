'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useMobileNav } from '@/components/MobileNavContext';
import {
  LayoutDashboard,
  BookOpen,
  CalendarDays,
  ShieldCheck,
  GraduationCap,
  X
} from 'lucide-react';

export function StudentSidebar() {
  const pathname = usePathname();
  const { student, stagedSectionIds } = useSmartAdvisor();
  const { openSidebar, closeMobileSidebar } = useMobileNav();
  const isMobileOpen = openSidebar === 'student';
  const [hash, setHash] = useState('');

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [pathname]);

  // Smooth-scroll to the anchored section when arriving on a deep link.
  useEffect(() => {
    if (!hash) return;
    const id = hash.replace(/^#/, '');
    const timer = window.setTimeout(() => {
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [pathname, hash]);

  const handleNavClick = (event: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    const [itemPath, itemHash = ''] = href.split('#');
    closeMobileSidebar();
    if (pathname !== itemPath) return;

    event.preventDefault();
    const nextHash = itemHash ? `#${itemHash}` : '';
    setHash(nextHash);
    window.history.replaceState(null, '', href);
    if (itemHash) {
      requestAnimationFrame(() => {
        document.getElementById(itemHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const navItems = [
    { label: 'Dashboard', href: '/student/dashboard', icon: LayoutDashboard },
    { label: 'Courses Radar', href: '/student/dashboard#course-radar', icon: BookOpen },
    { label: 'Weekly Schedule', href: '/student/schedule', icon: CalendarDays, badge: `${stagedSectionIds.length} staged` },
    { label: 'Completed Courses', href: '/student/completed-courses', icon: ShieldCheck },
    { label: 'Advising Clearance', href: '/student/dashboard#advising-clearance', icon: ShieldCheck, badge: 'Cleared' }
  ];

  const initials = student.name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

  const sidebarContent = (
    <>
      <div className="p-4 space-y-6">
        {/* Student Profile Card */}
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white font-bold flex items-center justify-center text-sm shadow-sm shrink-0">
              {initials || 'ST'}
            </div>
            <div className="overflow-hidden">
              <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">{student.name}</div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">{student.id}</div>
            </div>
          </div>

          {/* Auto-detected program resolved from the NSU Student ID suffix */}
          <div className="mt-2.5">
            <span
              title={student.program}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200 border border-indigo-100 dark:border-indigo-500/30 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide"
            >
              <GraduationCap className="w-3 h-3" />
              {student.programCode} &bull; <span className="font-mono tabular-nums">{student.creditsTotal} Cr</span>
            </span>
          </div>

          <div className="mt-3 pt-2.5 border-t border-slate-200/80 dark:border-slate-700 grid grid-cols-2 gap-2 text-[11px]">
            <div>
              <span className="text-slate-400 block">Standing</span>
              <span className="font-semibold text-slate-700 dark:text-slate-200">{student.standing}</span>
            </div>
            <div>
              <span className="text-slate-400 block">CGPA</span>
              <span className="font-mono font-bold text-indigo-700 dark:text-indigo-300 tabular-nums">{student.cgpa.toFixed(2)}</span>
            </div>
            <div className="col-span-2">
              <span className="text-slate-400 block">Credits Earned</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                {student.creditsCompleted} / {student.creditsTotal} Cr
              </span>
            </div>
          </div>
        </div>

        {/* Navigation links */}
        <nav className="space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-3 mb-2">
            Advising Workspace
          </div>
          {navItems.map((item) => {
            const [itemPath, itemHash = ''] = item.href.split('#');
            const expectedHash = itemHash ? `#${itemHash}` : '';
            const isActive = pathname === itemPath && hash === expectedHash;
            const Icon = item.icon;
            return (
              <Link
                key={item.label}
                href={item.href}
                onClick={(event) => handleNavClick(event, item.href)}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-nsu-teal/10 text-nsu-teal font-bold dark:bg-teal-500/15 dark:text-teal-300'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className={`w-4 h-4 ${isActive ? 'text-nsu-teal' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold tabular-nums ${
                      item.badge === 'Cleared'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                        : 'bg-indigo-100 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Footer telemetry */}
      <div className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            RDS Live Sync
          </span>
          <span className="font-bold text-slate-700 dark:text-slate-200">12ms Active</span>
        </div>
        <div className="text-[10px] text-slate-400 font-mono truncate">
          Cart Token: {student.cartToken}
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar (lg and up) */}
      <aside className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex-col justify-between shrink-0 hidden lg:flex min-h-[calc(100vh-2.75rem)]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer (below lg) */}
      {isMobileOpen && (
        <div className="lg:hidden">
          <div
            className="fixed inset-0 z-[60] bg-slate-900/60 backdrop-blur-sm"
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Student navigation"
            className="fixed inset-y-0 left-0 z-[70] w-72 max-w-[85vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <span className="font-heading font-bold text-xs text-slate-900 dark:text-slate-100">SmartAdvisor NSU</span>
              <button
                type="button"
                onClick={closeMobileSidebar}
                className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
