'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';

export type MobileSidebarKind = 'student' | 'admin';

interface MobileNavContextValue {
  openSidebar: MobileSidebarKind | null;
  openMobileSidebar: (kind: MobileSidebarKind) => void;
  closeMobileSidebar: () => void;
  toggleMobileSidebar: (kind: MobileSidebarKind) => void;
}

const MobileNavContext = createContext<MobileNavContextValue | null>(null);

/**
 * Shared state for the < lg slide-over sidebars used by students and IT admins.
 * Automatically closes whenever the route changes or Escape is pressed.
 */
export function MobileNavProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [openSidebar, setOpenSidebar] = useState<MobileSidebarKind | null>(null);

  const closeMobileSidebar = useCallback(() => setOpenSidebar(null), []);
  const openMobileSidebar = useCallback((kind: MobileSidebarKind) => setOpenSidebar(kind), []);
  const toggleMobileSidebar = useCallback((kind: MobileSidebarKind) => {
    setOpenSidebar((current) => (current === kind ? null : kind));
  }, []);

  useEffect(() => {
    setOpenSidebar(null);
  }, [pathname]);

  useEffect(() => {
    if (!openSidebar) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenSidebar(null);
    };
    window.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [openSidebar]);

  const value = useMemo<MobileNavContextValue>(
    () => ({ openSidebar, openMobileSidebar, closeMobileSidebar, toggleMobileSidebar }),
    [openSidebar, openMobileSidebar, closeMobileSidebar, toggleMobileSidebar]
  );

  return <MobileNavContext.Provider value={value}>{children}</MobileNavContext.Provider>;
}

export function useMobileNav(): MobileNavContextValue {
  const ctx = useContext(MobileNavContext);
  if (!ctx) {
    throw new Error('useMobileNav must be used inside MobileNavProvider');
  }
  return ctx;
}
