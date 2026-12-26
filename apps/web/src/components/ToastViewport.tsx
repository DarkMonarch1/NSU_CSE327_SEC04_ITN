'use client';

import React, { Suspense } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import {
  isAnimatedPortalRoute,
  resolveDashboardVariant,
} from '@/lib/dashboard-variant';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

function ToastViewportInner() {
  const { toasts, dismissToast } = useSmartAdvisor();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeVariant = resolveDashboardVariant(searchParams);
  const isAnimatedPortal =
    isAnimatedPortalRoute(pathname) && activeVariant !== 'classic';

  if (!isAnimatedPortal) {
    if (toasts.length === 0) return null;

    return (
      <div
        className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 w-[min(22rem,calc(100vw-2.5rem))] pointer-events-none"
        aria-live="polite"
        aria-atomic="false"
      >
        {toasts.map((toast) => {
          const tone =
            toast.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/90 dark:border-emerald-800 dark:text-emerald-200'
              : toast.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/90 dark:border-rose-800 dark:text-rose-200'
              : toast.type === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900 dark:bg-amber-950/90 dark:border-amber-800 dark:text-amber-200'
              : 'bg-white border-slate-200 text-slate-800 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100';

          const Icon =
            toast.type === 'success'
              ? CheckCircle2
              : toast.type === 'error'
              ? XCircle
              : toast.type === 'warning'
              ? AlertTriangle
              : Info;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-lg text-xs font-medium ${tone}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="fixed bottom-5 right-5 z-[110] flex flex-col gap-2 w-[min(22rem,calc(100vw-2.5rem))] pointer-events-none"
      aria-live="polite"
      aria-atomic="false"
    >
      <AnimatePresence mode="popLayout" initial={false}>
        {toasts.map((toast) => {
          const tone =
            toast.type === 'success'
              ? 'bg-[#FAF2DC] border-[#C59B27]/45 text-[#5C4408] dark:bg-[#1E1A0F]/95 dark:border-[#E5BE5C]/45 dark:text-[#F4D582]'
              : toast.type === 'error'
                ? 'bg-[#F9EAE7] border-[#8E2B20]/35 text-[#8E2B20] dark:bg-[#2E1412]/95 dark:border-[#C45648]/45 dark:text-[#F4ACA3]'
                : toast.type === 'warning'
                  ? 'bg-[#F8ECE8] border-[#7C3A2C]/35 text-[#7C3A2C] dark:bg-[#2C1814]/95 dark:border-[#E08B74]/40 dark:text-[#F4C4A8]'
                  : 'bg-[#E8F1FA] border-[#164E80]/30 text-[#164E80] dark:bg-[#0D2140]/95 dark:border-[#7CC0FA]/35 dark:text-[#9AD0FC]';

          const Icon =
            toast.type === 'success'
              ? CheckCircle2
              : toast.type === 'error'
                ? XCircle
                : toast.type === 'warning'
                  ? AlertTriangle
                  : Info;

          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96, transition: { duration: 0.16 } }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              role="status"
              className={`pointer-events-auto flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 shadow-[0_12px_28px_rgba(6,23,66,0.16)] backdrop-blur-md text-[13px] font-medium ${tone}`}
            >
              <Icon className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="flex-1 leading-snug">{toast.message}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}

/**
 * Floating toast viewport anchored to the bottom-right corner.
 * On Animated Crest portal routes, enforces >= 13px typography and Ivory/Sapphire
 * Crest tokens (Gold, Terracotta Crimson, Edge Cerulean — zero emerald/green).
 * On Classic routes, preserves exact pre-redesign toast markup and styling.
 */
export function ToastViewport() {
  return (
    <Suspense fallback={null}>
      <ToastViewportInner />
    </Suspense>
  );
}
