'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useMobileNav } from '@/components/MobileNavContext';
import {
  Activity,
  Flame,
  Server,
  Database,
  Bell,
  Settings,
  Cpu,
  X
} from 'lucide-react';

export function AdminSidebar() {
  const pathname = usePathname();
  const { escalations, metrics } = useSmartAdvisor();
  const { openSidebar, closeMobileSidebar } = useMobileNav();
  const isMobileOpen = openSidebar === 'admin';
  const [hash, setHash] = useState('');

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash);
    syncHash();
    window.addEventListener('hashchange', syncHash);
    return () => window.removeEventListener('hashchange', syncHash);
  }, [pathname]);

  // Smooth-scroll to the anchored admin section when arriving on a deep link.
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

  const openEscalationsCount = escalations.filter((e) => e.status === 'Open').length;

  const navItems = [
    { label: 'System Health', href: '/admin/health', icon: Activity },
    {
      label: 'Seat Escalations',
      href: '/admin/escalations',
      icon: Flame,
      badge: openEscalationsCount > 0 ? `${openEscalationsCount} SEV-1` : undefined
    },
    { label: 'Service Nodes', href: '/admin/health#service-nodes', icon: Server, badge: `${metrics.apiNodes} Active` },
    { label: 'Database Pool', href: '/admin/health#database-pool', icon: Database, badge: `${metrics.poolUsed}/${metrics.poolTotal}` },
    { label: 'Alert Log', href: '/admin/health#alert-log', icon: Bell },
    { label: 'Infrastructure', href: '/admin/health#infrastructure', icon: Settings },
  ];

  const sidebarContent = (
    <>
      <div className="p-4 space-y-6">
        {/* Title */}
        <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700/80">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white font-bold flex items-center justify-center text-sm shadow-sm shrink-0">
              <Cpu className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-sm text-white">IT Operations Hub</div>
              <div className="text-[10px] font-mono text-slate-400">Dhaka Edge Gateway</div>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="space-y-1">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 px-3 mb-2 font-mono">
            Telemetry &amp; Infrastructure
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
                    ? 'bg-rose-600 text-white font-bold shadow-sm'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold tabular-nums font-mono ${
                      item.badge.includes('SEV-1')
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 animate-pulse'
                        : 'bg-slate-800 text-slate-300 border border-slate-700'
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
      <div className="p-4 border-t border-slate-800 space-y-2">
        <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
          <span className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            PRODUCTION RDS
          </span>
          <span className="text-slate-300">ap-south-1</span>
        </div>
        <div className="text-[10px] text-slate-500 font-mono">
          Dhaka Edge &bull; Cluster Healthy
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Desktop sidebar (lg and up) */}
      <aside className="w-64 bg-slate-900 text-white border-r border-slate-800 flex-col justify-between shrink-0 hidden lg:flex min-h-[calc(100vh-2.75rem)]">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over drawer (below lg) */}
      {isMobileOpen && (
        <div className="lg:hidden">
          <div
            className="fixed inset-0 z-[60] bg-slate-900/70 backdrop-blur-sm"
            onClick={closeMobileSidebar}
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            className="fixed inset-y-0 left-0 z-[70] w-72 max-w-[85vw] bg-slate-900 text-white border-r border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-800">
              <span className="font-heading font-bold text-xs text-white">SmartAdvisor Admin</span>
              <button
                type="button"
                onClick={closeMobileSidebar}
                className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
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
