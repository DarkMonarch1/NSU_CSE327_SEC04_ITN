'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Columns2, ExternalLink, Moon, Sun } from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { BrandLogo } from '@/components/brand/BrandLogo';
import { useTheme } from '@/components/ThemeProvider';
import { StudentDashboardClassic } from '@/components/student/StudentDashboardClassic';
import { StudentDashboardV5 } from '@/components/student/StudentDashboardV5';
import { StudentDashboardAnimated } from '@/components/student/animated/StudentDashboardAnimated';

const DEFAULT_DASHBOARD_VIEW = process.env.NEXT_PUBLIC_DASHBOARD_VARIANT ?? 'animated';

const DESIGN_WIDTH = 1440;
const DESIGN_HEIGHT = 900;

interface ScaledFrameProps {
  title: string;
  src: string;
  badgeText: string;
  badgeTone: 'classic' | 'v5';
  onOpenFull: () => void;
  iframeRef: React.RefObject<HTMLIFrameElement>;
  onLoad: () => void;
}

function ScaledFrame({
  title,
  src,
  badgeText,
  badgeTone,
  onOpenFull,
  iframeRef,
  onLoad,
}: ScaledFrameProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);
  const [viewportH, setViewportH] = useState(DESIGN_HEIGHT);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nextScale = rect.width / DESIGN_WIDTH;
      setScale(nextScale);
      setViewportH(Math.max(DESIGN_HEIGHT, Math.round(rect.height / nextScale)));
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex flex-col min-w-0 min-h-0 h-full rounded-2xl overflow-hidden border border-slate-300/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-lg">
      {/* Pane Label Bar */}
      <div className="h-11 px-3.5 flex items-center justify-between gap-3 bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
              badgeTone === 'v5'
                ? 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200'
                : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
            }`}
          >
            {badgeText}
          </span>
          <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
            {title}
          </span>
          <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            1440px &times; {Math.round(scale * 100)}%
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenFull}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors shrink-0 cursor-pointer"
        >
          <span>Open Full</span>
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>

      {/* Auto-scaled 1440px Desktop Viewport */}
      <div ref={containerRef} className="relative flex-1 min-h-0 overflow-hidden bg-slate-50 dark:bg-slate-950">
        <iframe
          ref={iframeRef}
          src={src}
          title={title}
          onLoad={onLoad}
          style={{
            width: `${DESIGN_WIDTH}px`,
            height: `${viewportH}px`,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            border: 'none',
            display: 'block',
          }}
        />
      </div>
    </div>
  );
}

function StudentDashboardCompareView() {
  const router = useRouter();
  const { isDark, setTheme } = useTheme();
  const classicRef = useRef<HTMLIFrameElement | null>(null);
  const v5Ref = useRef<HTMLIFrameElement | null>(null);

  const syncIframeTheme = useCallback(
    (iframe: HTMLIFrameElement | null, dark: boolean) => {
      try {
        const doc = iframe?.contentDocument;
        if (doc) {
          doc.documentElement.classList.toggle('dark', dark);
          doc.documentElement.style.colorScheme = dark ? 'dark' : 'light';
        }
        if (typeof window !== 'undefined') {
          iframe?.contentWindow?.postMessage(
            { type: 'SMARTADVISOR_THEME_SYNC', theme: dark ? 'dark' : 'light' },
            window.location.origin
          );
        }
      } catch {
        // Ignore cross-origin edge cases (iframes are same-origin).
      }
    },
    []
  );

  useEffect(() => {
    syncIframeTheme(classicRef.current, isDark);
    syncIframeTheme(v5Ref.current, isDark);
  }, [isDark, syncIframeTheme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const data = event.data as { type?: unknown; theme?: unknown } | null;
      if (
        data?.type === 'SMARTADVISOR_THEME_SYNC' &&
        (data.theme === 'dark' || data.theme === 'light')
      ) {
        setTheme(data.theme);
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [setTheme]);

  const switchView = (next: 'compare' | 'v5' | 'classic') => {
    if (next === 'compare') {
      router.push('/student/dashboard');
    } else {
      router.push(`/student/dashboard?view=${next}`);
    }
  };

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-slate-200 dark:bg-slate-950">
      {/* Slim Top Comparison Bar */}
      <header className="h-12 px-4 bg-[#0F172A] text-white border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo size={22} tone="light" />
          <span className="font-heading text-sm font-semibold tracking-tight truncate">
            Student Dashboard Compare
          </span>
        </div>

        {/* Segmented Mode Switch */}
        <div
          className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-800/90 border border-slate-700/80"
          role="tablist"
          aria-label="Dashboard view mode"
        >
          <button
            type="button"
            onClick={() => switchView('compare')}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-white text-slate-900 shadow-sm cursor-pointer"
          >
            <Columns2 className="w-3.5 h-3.5" />
            <span>Side-by-Side</span>
          </button>
          <button
            type="button"
            onClick={() => switchView('v5')}
            className="px-3 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer"
          >
            Crafted v5 Full
          </button>
          <button
            type="button"
            onClick={() => switchView('classic')}
            className="px-3 py-1 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-700/70 transition-colors cursor-pointer"
          >
            Classic Full
          </button>
        </div>

        {/* Synced Light / Dark Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setTheme(isDark ? 'light' : 'dark')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 transition-colors cursor-pointer"
            aria-label={isDark ? 'Switch both to light mode' : 'Switch both to dark mode'}
          >
            {isDark ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5 text-sky-300" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </header>

      {/* Split Live Desktop Viewports */}
      <div className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-2 gap-3">
        <ScaledFrame
          badgeText="Before"
          badgeTone="classic"
          title="Classic Dashboard"
          src="/student/dashboard?view=classic&embed=1"
          onOpenFull={() => switchView('classic')}
          iframeRef={classicRef}
          onLoad={() => syncIframeTheme(classicRef.current, isDark)}
        />
        <ScaledFrame
          badgeText="After"
          badgeTone="v5"
          title="Crafted v5 Dashboard"
          src="/student/dashboard?view=v5&embed=1"
          onOpenFull={() => switchView('v5')}
          iframeRef={v5Ref}
          onLoad={() => syncIframeTheme(v5Ref.current, isDark)}
        />
      </div>
    </div>
  );
}

function StudentDashboardRouter() {
  const searchParams = useSearchParams();
  const view = searchParams.get('view') ?? DEFAULT_DASHBOARD_VIEW;

  if (view === 'classic') {
    return <StudentDashboardClassic />;
  }
  if (view === 'v5') {
    return <StudentDashboardV5 />;
  }
  if (view === 'compare') {
    return <StudentDashboardCompareView />;
  }
  return <StudentDashboardAnimated />;
}

export default function StudentDashboardPage() {
  return (
    <AuthGuard allowedRole="student">
      <Suspense fallback={null}>
        <StudentDashboardRouter />
      </Suspense>
    </AuthGuard>
  );
}
