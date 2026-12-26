'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, MotionConfig, motion, useReducedMotion } from 'motion/react';
import { Menu, X } from 'lucide-react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/components/ThemeProvider';
import { BrandLogo, NsuSeal } from '@/components/brand/BrandLogo';
import { api } from '@/lib/api';
import {
  getPortalIdentityMeta,
  PortalIdentityMeta,
} from '@/lib/dashboard-variant';
import {
  useDelayedOfflineNotice,
  useSearchShortcut,
} from './hooks/usePortalShellHooks';
import {
  CrestBellIcon,
  CrestGuideIcon,
  CrestMoonIcon,
  CrestSearchIcon,
  CrestShieldIcon,
  CrestSignOutIcon,
  CrestSunIcon,
  PortalChairSealIcon,
  PortalCoursesIcon,
  PortalEscalationIcon,
  PortalExceptionsIcon,
  PortalHealthIcon,
  PortalRulesIcon,
} from './PortalCrestIcons';
import { PortalMobileNavDrawer } from './PortalMobileNavDrawer';
import { PortalNotificationsDrawer } from './PortalNotificationsDrawer';
import { PortalAiGuideDrawer } from './PortalAiGuideDrawer';
import { PORTAL_EASE } from './widgets/MotionSurface';
import './portal-animated.css';

export type FacultyPortalNavKey = 'exceptions' | 'courses' | 'rules';
export type AdminPortalNavKey = 'health' | 'escalations';
export type PortalNavKey = FacultyPortalNavKey | AdminPortalNavKey;

export interface PortalAnimatedShellProps {
  portalKind: 'faculty' | 'admin';
  activeNav: PortalNavKey;
  searchQuery?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

interface PortalShellNavItem {
  key: PortalNavKey;
  label: string;
  shortLabel: string;
  href: string;
  icon: React.ComponentType<{ className?: string; size?: number; strokeWidth?: number }>;
  badge?: number;
  badgeTone?: 'gold' | 'bad';
}

interface PortalAnimatedShellContextValue {
  identity: PortalIdentityMeta;
  openNotifications: () => void;
  openAiGuide: () => void;
  buildPortalHref: (path: string, extraParams?: Record<string, string | undefined>) => string;
  sseConnected: boolean;
}

const PortalAnimatedShellContext = createContext<PortalAnimatedShellContextValue | null>(null);

export function usePortalAnimatedShell(): PortalAnimatedShellContextValue {
  const ctx = useContext(PortalAnimatedShellContext);
  if (!ctx) {
    throw new Error('usePortalAnimatedShell must be used inside <PortalAnimatedShell>');
  }
  return ctx;
}

export function PortalAnimatedShell({
  portalKind,
  activeNav,
  searchQuery,
  onSearchChange,
  searchPlaceholder,
  headerActions,
  children,
}: PortalAnimatedShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const prefersReduced = useReducedMotion();
  const { session, logout } = useAuth();
  const { isDark, setTheme } = useTheme();
  const {
    exceptions,
    escalations,
    notifications,
    unreadNotificationCount,
    markNotificationsRead,
    dismissNotification,
    clearNotifications,
    auditLog,
    seatRequestRevision,
    sseConnected,
    realtimeTransport,
  } = useSmartAdvisor();

  const identity = useMemo(() => getPortalIdentityMeta(session), [session]);

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);
  const [pendingSeatRequests, setPendingSeatRequests] = useState(0);

  const [localSearch, setLocalSearch] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const isSearchControlled = typeof onSearchChange === 'function';
  const effectiveSearch = isSearchControlled ? (searchQuery ?? '') : localSearch;
  const viewParam = searchParams.get('view');

  const showOfflineNotice = useDelayedOfflineNotice(sseConnected, 3000);
  useSearchShortcut(searchInputRef);

  const buildPortalHref = useCallback(
    (path: string, extraParams?: Record<string, string | undefined>) => {
      const qs = new URLSearchParams();
      if (extraParams) {
        for (const [key, val] of Object.entries(extraParams)) {
          if (val) qs.set(key, val);
        }
      }
      if (viewParam) qs.set('view', viewParam);
      const query = qs.toString();
      return query ? `${path}?${query}` : path;
    },
    [viewParam]
  );

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (portalKind !== 'faculty' || !identity.isItn || !session?.token) {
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
  }, [portalKind, identity.isItn, session?.token, seatRequestRevision]);

  const handleToggleTheme = useCallback(() => {
    if (typeof document !== 'undefined') {
      const root = document.documentElement;
      root.classList.add('crest-no-transitions');
      setTheme(isDark ? 'light' : 'dark');
      void root.offsetHeight;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          root.classList.remove('crest-no-transitions');
        });
      });
    } else {
      setTheme(isDark ? 'light' : 'dark');
    }
  }, [isDark, setTheme]);

  const pendingExceptionsCount = useMemo(
    () => exceptions.filter((item) => item.status === 'pending').length,
    [exceptions]
  );

  const openEscalationsCount = useMemo(
    () => escalations.filter((item) => item.status === 'Open').length,
    [escalations]
  );

  const navItems: PortalShellNavItem[] = useMemo(() => {
    if (portalKind === 'admin') {
      return [
        {
          key: 'health',
          label: 'System Health',
          shortLabel: 'System Health',
          href: '/admin/health',
          icon: PortalHealthIcon,
        },
        {
          key: 'escalations',
          label: 'Seat Escalations',
          shortLabel: 'Seat Escalations',
          href: '/admin/escalations',
          icon: PortalEscalationIcon,
          badge: openEscalationsCount > 0 ? openEscalationsCount : undefined,
          badgeTone: 'bad',
        },
      ];
    }

    return [
      {
        key: 'exceptions',
        label: 'Exceptions Queue',
        shortLabel: 'Exceptions',
        href: '/faculty/exceptions',
        icon: PortalExceptionsIcon,
        badge: pendingExceptionsCount > 0 ? pendingExceptionsCount : undefined,
        badgeTone: 'gold',
      },
      {
        key: 'courses',
        label: 'Courses & Capacity',
        shortLabel: 'Courses',
        href: '/faculty/courses',
        icon: PortalCoursesIcon,
        badge: identity.isItn && pendingSeatRequests > 0 ? pendingSeatRequests : undefined,
        badgeTone: 'gold',
      },
      {
        key: 'rules',
        label: 'Bypass Rules',
        shortLabel: 'Bypass Rules',
        href: '/faculty/rules',
        icon: PortalRulesIcon,
      },
    ];
  }, [
    portalKind,
    openEscalationsCount,
    pendingExceptionsCount,
    identity.isItn,
    pendingSeatRequests,
  ]);

  const homeHref = portalKind === 'admin' ? '/admin/health' : '/faculty/exceptions';

  const handleNavigate = useCallback(
    (href: string) => {
      setMobileMenuOpen(false);
      router.push(buildPortalHref(href));
    },
    [router, buildPortalHref]
  );

  const handleSearchInput = (value: string) => {
    if (onSearchChange) {
      onSearchChange(value);
    } else {
      setLocalSearch(value);
    }
  };

  const contextValue = useMemo<PortalAnimatedShellContextValue>(
    () => ({
      identity,
      openNotifications: () => setNotificationsOpen(true),
      openAiGuide: () => setAiGuideOpen(true),
      buildPortalHref,
      sseConnected,
    }),
    [identity, buildPortalHref, sseConnected]
  );

  const defaultSearchPlaceholder =
    portalKind === 'admin'
      ? 'Search students, courses, or records…'
      : 'Search student ID, course, or section…';

  return (
    <MotionConfig reducedMotion="user">
      <PortalAnimatedShellContext.Provider value={contextValue}>
        <div
          className="crest-dash"
          data-portal-role={identity.tone}
          data-realtime-transport={realtimeTransport}
          data-realtime-connected={sseConnected ? 'true' : 'false'}
        >
          {/* ================= SLIM FLOATING LEFT ICON RAIL ================= */}
          <aside
            className="crest-rail"
            aria-label={
              portalKind === 'admin'
                ? 'Primary IT Admin dock'
                : 'Primary Faculty dock'
            }
          >
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
              className="crest-rail-logo"
              aria-label="SmartAdvisor portal home"
              onClick={() => handleNavigate(homeHref)}
            >
              <BrandLogo size={26} tone="auto" />
            </motion.button>

            <nav className="crest-rail-group" aria-label="Portal navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeNav === item.key;
                return (
                  <motion.button
                    key={item.key}
                    type="button"
                    whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                    className={`crest-rail-btn ${isActive ? 'active' : ''}`}
                    aria-label={item.label}
                    title={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => handleNavigate(item.href)}
                  >
                    {isActive && (
                      <motion.span
                        layoutId="portal-rail-active"
                        className="crest-rail-active-bg"
                        transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                      />
                    )}
                    <span className="crest-rail-ic">
                      <Icon size={19} strokeWidth={1.85} />
                    </span>
                    {typeof item.badge === 'number' && item.badge > 0 && (
                      <motion.span
                        key={item.badge}
                        initial={prefersReduced ? false : { scale: 0.65 }}
                        animate={{ scale: 1 }}
                        transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
                        className={`crest-rail-badge crest-tabular ${
                          item.badgeTone === 'bad' ? 'bad' : ''
                        }`}
                      >
                        {item.badge > 99 ? '99+' : item.badge}
                      </motion.span>
                    )}
                  </motion.button>
                );
              })}
            </nav>

            <div
              className="crest-rail-avatar"
              title={`${identity.displayName} (${identity.roleBadgeLabel})`}
            >
              <span className="crest-avatar-disc">{identity.initials}</span>
              <span className="crest-avatar-name">{identity.railShortName}</span>
            </div>

            <span className="crest-rail-divider" aria-hidden="true" />

            <div className="crest-rail-group">
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-rail-btn"
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                title={isDark ? 'Ivory Crest (Light)' : 'Sapphire Crest (Dark)'}
                onClick={handleToggleTheme}
              >
                <span className="crest-rail-ic">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span
                      key={isDark ? 'sun' : 'moon'}
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.25 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.25 }}
                      transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
                      style={{ display: 'inline-flex' }}
                    >
                      {isDark ? <CrestSunIcon size={18} /> : <CrestMoonIcon size={18} />}
                    </motion.span>
                  </AnimatePresence>
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-rail-btn"
                aria-label="Open advising guide"
                title="SmartAdvisor AI Guide"
                onClick={() => setAiGuideOpen(true)}
              >
                <span className="crest-rail-ic">
                  <CrestGuideIcon size={18} />
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-rail-btn"
                aria-label="Notifications and audit log"
                title="Notifications & Audit Log"
                onClick={() => setNotificationsOpen(true)}
              >
                <span className="crest-rail-ic">
                  <CrestBellIcon size={18} />
                </span>
                {unreadNotificationCount > 0 && (
                  <motion.span
                    key={unreadNotificationCount}
                    initial={prefersReduced ? false : { scale: 0.6 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
                    className="crest-rail-badge crest-tabular"
                  >
                    {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                  </motion.span>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-rail-btn"
                aria-label="Sign out"
                title="Sign out"
                onClick={() => {
                  logout();
                  router.replace('/login');
                }}
              >
                <span className="crest-rail-ic">
                  <CrestSignOutIcon size={18} />
                </span>
              </motion.button>
            </div>
          </aside>

          {/* ================= MOBILE SLIDE-IN DRAWER (< 1024px) ================= */}
          <PortalMobileNavDrawer
            open={mobileMenuOpen}
            onClose={() => setMobileMenuOpen(false)}
            identity={identity}
            navItems={navItems}
            activeNav={activeNav}
            unreadNotificationCount={unreadNotificationCount}
            isDark={isDark}
            onNavigate={handleNavigate}
            onOpenAiGuide={() => setAiGuideOpen(true)}
            onOpenNotifications={() => setNotificationsOpen(true)}
            onToggleTheme={handleToggleTheme}
            onSignOut={() => {
              logout();
              router.replace('/login');
            }}
          />

          {/* ================= MAIN SCULPTED SHELL ================= */}
          <main className="crest-shell">
            {/* Mobile Bar (< 1024px) */}
            <div className="crest-mobile-bar">
              <button
                type="button"
                className="crest-circle-btn"
                aria-label="Open navigation menu"
                onClick={() => setMobileMenuOpen(true)}
              >
                <Menu className="w-5 h-5" />
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <BrandLogo size={24} tone="auto" />
                <span className="crest-card-title">SmartAdvisor</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="crest-circle-btn"
                  aria-label="Open AI guide"
                  onClick={() => setAiGuideOpen(true)}
                >
                  <CrestGuideIcon size={17} />
                </button>
                <button
                  type="button"
                  className="crest-circle-btn"
                  aria-label="Notifications and audit log"
                  onClick={() => setNotificationsOpen(true)}
                >
                  <CrestBellIcon size={17} />
                </button>
              </div>
            </div>

            {/* Balanced 3-Column Sculpted Notch Header (Tabs | Centered Search | Role & Actions) */}
            <header className="crest-header">
              <div className="crest-header-left">
                <nav
                  className="crest-seg-tabs"
                  aria-label={
                    portalKind === 'admin' ? 'Admin workspace views' : 'Faculty workspace views'
                  }
                >
                  {navItems.map((item) => {
                    const active = activeNav === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        aria-current={active ? 'page' : undefined}
                        className={`crest-seg-tab ${active ? 'active' : ''}`}
                        onClick={() => handleNavigate(item.href)}
                      >
                        {active && (
                          <motion.span
                            layoutId="portal-mode-pill"
                            className="crest-seg-pill"
                            transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                          />
                        )}
                        <span className="crest-seg-lbl">
                          <span>{item.shortLabel}</span>
                          {typeof item.badge === 'number' && item.badge > 0 && (
                            <span
                              className={`crest-seg-count crest-tabular ${
                                item.badgeTone === 'bad' && !active ? 'bad' : ''
                              }`}
                            >
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <form
                className="crest-search-notch"
                onSubmit={(e) => e.preventDefault()}
                role="search"
              >
                <span className="crest-search-ic-disc">
                  <CrestSearchIcon size={15} />
                </span>
                <input
                  ref={searchInputRef}
                  type="text"
                  value={effectiveSearch}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  placeholder={searchPlaceholder ?? defaultSearchPlaceholder}
                  aria-label={searchPlaceholder ?? defaultSearchPlaceholder}
                  className="crest-search-input crest-native"
                />
                <AnimatePresence mode="popLayout" initial={false}>
                  {effectiveSearch ? (
                    <motion.button
                      key="search-clear"
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.92 }}
                      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
                      transition={{ duration: 0.14, ease: PORTAL_EASE }}
                      className="crest-search-clear"
                      aria-label="Clear search"
                      onClick={() => {
                        handleSearchInput('');
                        searchInputRef.current?.focus();
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </motion.button>
                  ) : (
                    <motion.span
                      key="search-kbd"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.14, ease: PORTAL_EASE }}
                      className="crest-search-kbd"
                      aria-hidden="true"
                    >
                      /
                    </motion.span>
                  )}
                </AnimatePresence>
              </form>

              <div className="crest-head-actions">
                <AnimatePresence>
                  {showOfflineNotice && !sseConnected && (
                    <motion.span
                      key="offline-notice"
                      initial={{ opacity: 0, scale: 0.94 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.94 }}
                      transition={{ duration: 0.16, ease: PORTAL_EASE }}
                      className="crest-live-pill offline"
                      role="status"
                    >
                      <span className="crest-offline-dot" aria-hidden="true" />
                      <span>Reconnecting…</span>
                    </motion.span>
                  )}
                </AnimatePresence>

                {headerActions}

                <span className="portal-role-badge">
                  {identity.isChair ? (
                    <PortalChairSealIcon size={15} />
                  ) : (
                    <CrestShieldIcon size={15} />
                  )}
                  <span>{identity.roleBadgeLabel}</span>
                </span>
              </div>
            </header>

            {/* Route Workspace Content */}
            {children}

            {/* Single Institutional Footer */}
            <footer className="portal-shell-foot">
              <span className="portal-shell-brand">
                <NsuSeal size={17} tone="auto" />
                <span>North South University</span>
              </span>
              <span className="crest-subtle crest-tabular">
                Term 271 · {identity.displayName}
              </span>
            </footer>
          </main>

          {/* Self-Contained Notifications & Audit Drawer */}
          <PortalNotificationsDrawer
            open={notificationsOpen}
            onClose={() => setNotificationsOpen(false)}
            notifications={notifications}
            auditLog={auditLog}
            onMarkRead={markNotificationsRead}
            onDismissNotification={dismissNotification}
            onClearNotifications={clearNotifications}
          />

          {/* Self-Contained AI Guide Drawer */}
          <PortalAiGuideDrawer
            open={aiGuideOpen}
            onClose={() => setAiGuideOpen(false)}
            portalKind={portalKind}
            token={session?.token}
          />
        </div>
      </PortalAnimatedShellContext.Provider>
    </MotionConfig>
  );
}
