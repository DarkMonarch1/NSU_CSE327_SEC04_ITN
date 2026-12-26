'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import {
  isAnimatedPortalRoute,
  resolveDashboardVariant,
} from '@/lib/dashboard-variant';
import { Bot, Loader2, MessageCircle, Minus, Send, Sparkles, X } from 'lucide-react';

const STARTER_PROMPTS_BY_ROLE = {
  student: [
    'How does Auto-Advisor work?',
    'How do I request a full seat?',
    'What are NSU lab & 499 credits?',
    'How do I upload my RDS3 PDF?'
  ],
  faculty: [
    'How do I expand section seat capacity?',
    'How do I approve a student seat request?',
    'Which courses can a Department Chair manage?',
    'How do I review advising exceptions?'
  ],
  admin: [
    "How do I reset a student's advising timer?",
    "How do I change a student's credit limit?",
    'How do I assign a Department Chairman role?',
    'How do I edit database records quickly?'
  ]
} as const;

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const WELCOME_MESSAGES = {
  student: "Hi! I'm your SmartAdvisor NSU student guide. Ask me about courses, Auto-Advisor, credit rules, seat requests, or your transcript.",
  faculty: "Hi! I'm your SmartAdvisor NSU faculty guide. Ask me about your department's courses, section capacity, seat requests, or advising exceptions.",
  admin: "Hi! I'm your SmartAdvisor NSU admin guide. Ask me about student advising controls, credit limits, roles, or database tools."
} as const;

export function SmartAdvisorAssistant() {
  const { session, isLoggedIn } = useAuth();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatEntry[]>([
    { id: 'assistant-welcome', role: 'assistant', content: WELCOME_MESSAGES.student }
  ]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const token = session?.token;
  const role = session?.role === 'admin'
    ? 'admin'
    : session?.role === 'faculty' || session?.role?.startsWith('chair_')
    ? 'faculty'
    : 'student';
  const starterPrompts = STARTER_PROMPTS_BY_ROLE[role];
  const welcomeMessage = WELCOME_MESSAGES[role];

  const activeDashboardView = resolveDashboardVariant(searchParams);
  const isPortalNonClassic =
    isAnimatedPortalRoute(pathname) && activeDashboardView !== 'classic';
  const hidden =
    !isLoggedIn ||
    !token ||
    pathname === '/' ||
    pathname === '/login' ||
    searchParams.get('embed') === '1' ||
    isPortalNonClassic;

  useEffect(() => {
    setMessages((previous) => previous.length === 1 && previous[0].id === 'assistant-welcome'
      ? [{ id: 'assistant-welcome', role: 'assistant', content: welcomeMessage }]
      : previous);
  }, [welcomeMessage]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth'
    });
  }, [messages, open, sending]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setOpen(false);
      setCompact(true);
    }, 60_000);
    return () => window.clearTimeout(timer);
  }, [open, input, messages, sending]);

  if (hidden) return null;

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || sending || !token) return;

    const userId = `user-${Date.now()}`;
    setError(null);
    setInput('');
    setMessages((previous) => [...previous, { id: userId, role: 'user', content: question }]);
    setSending(true);

    try {
      const result = await api.askAssistant(token, question);
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: result.answer
        }
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'The SmartAdvisor Assistant is unavailable right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void ask(input);
  };

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => {
            setCompact(false);
            setOpen(true);
          }}
          aria-label="Ask SmartAdvisor AI"
          aria-expanded={open}
          className={`fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 rounded-full bg-nsu-navy hover:bg-nsu-navyLight text-white ${
            compact ? 'px-3 py-2.5 text-xs' : 'pl-3.5 pr-4 py-3 text-xs sm:text-sm'
          } font-bold shadow-xl border border-white/10 transition-all cursor-pointer dark:bg-teal-600 dark:hover:bg-teal-500`}
        >
          <span className="relative flex items-center justify-center">
            <MessageCircle className="w-4 h-4" />
            <Sparkles className="w-2.5 h-2.5 text-teal-300 absolute -top-1 -right-1.5" />
          </span>
          <span>{compact ? 'AI Guide' : 'Ask SmartAdvisor AI'}</span>
        </button>
      )}

      {open && (
        <section
          aria-label="SmartAdvisor AI Assistant"
          className="fixed bottom-5 right-5 z-40 w-[min(24rem,calc(100vw-2.5rem))] max-h-[min(36rem,calc(100vh-6rem))] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2.5 bg-nsu-navy text-white px-4 py-3 dark:bg-slate-950">
            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-teal-300" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-heading font-bold leading-tight">SmartAdvisor AI</div>
              <div className="text-[10px] text-slate-300 uppercase tracking-wider font-semibold">
                Domain-locked NSU advising guide
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setCompact(true);
              }}
              aria-label="Minimize SmartAdvisor AI Assistant"
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setCompact(true);
              }}
              aria-label="Close SmartAdvisor AI Assistant"
              className="p-1.5 rounded-lg hover:bg-white/10 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-[13rem] max-h-72 bg-slate-50/70 dark:bg-slate-950/40"
          >
            {messages.map((entry) => (
              <div
                key={entry.id}
                className={`flex ${entry.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                    entry.role === 'user'
                      ? 'bg-nsu-teal text-white rounded-br-md dark:bg-teal-600'
                      : 'bg-white text-slate-700 border border-slate-200 rounded-bl-md dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                  }`}
                >
                  {entry.content}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking SmartAdvisor knowledge…
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 bg-white px-3.5 pt-2.5 pb-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={sending}
                  onClick={() => void ask(prompt)}
                  className="rounded-full border border-slate-200 bg-slate-50 hover:border-nsu-teal hover:bg-teal-50 hover:text-nsu-teal px-2.5 py-1 text-[10px] font-semibold text-slate-600 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-teal-500 dark:hover:bg-teal-950/40 dark:hover:text-teal-300"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {error && (
              <div className="mb-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Ask about courses, credits, seats…"
                aria-label="Ask SmartAdvisor AI a question"
                className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-nsu-teal dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={sending || input.trim().length === 0}
                aria-label="Send message"
                className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-nsu-teal hover:bg-nsu-tealLight text-white transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </section>
      )}
    </>
  );
}
