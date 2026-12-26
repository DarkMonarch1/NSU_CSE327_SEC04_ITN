'use client';

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Loader2, Send, X } from 'lucide-react';
import { api } from '@/lib/api';
import { useEscapeClose } from './hooks/usePortalShellHooks';
import { CrestGuideIcon } from './PortalCrestIcons';
import { PORTAL_EASE } from './widgets/MotionSurface';

const PORTAL_AI_PROMPTS = {
  faculty: [
    'How do I expand section seat capacity?',
    'How do I approve a student seat request?',
    'Which courses can a Department Chair manage?',
    'How do I review advising exceptions?',
  ],
  admin: [
    "How do I reset a student's advising timer?",
    "How do I change a student's credit limit?",
    'How do I assign a Department Chairman role?',
    'How do I edit database records quickly?',
  ],
} as const;

const PORTAL_AI_WELCOME = {
  faculty:
    "Hi! Ask me about your department's courses, section capacity, seat requests, or advising exceptions.",
  admin:
    'Hi! Ask me about student advising timers, credit limits, roles, or database quick-edit controls.',
} as const;

export interface PortalAiGuideDrawerProps {
  open: boolean;
  onClose: () => void;
  portalKind: 'faculty' | 'admin';
  token: string | undefined;
}

interface AiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export function PortalAiGuideDrawer({
  open,
  onClose,
  portalKind,
  token,
}: PortalAiGuideDrawerProps) {
  const prefersReduced = useReducedMotion();
  const [messages, setMessages] = useState<AiMessage[]>([
    { id: 'welcome', role: 'assistant', content: PORTAL_AI_WELCOME[portalKind] },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEscapeClose(open, onClose);

  useEffect(() => {
    setMessages((prev) =>
      prev.length === 1 && prev[0].id === 'welcome'
        ? [{ id: 'welcome', role: 'assistant', content: PORTAL_AI_WELCOME[portalKind] }]
        : prev
    );
  }, [portalKind]);

  useEffect(() => {
    if (!open || !scrollRef.current) return;
    scrollRef.current.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth',
    });
  }, [messages, open, sending]);

  const ask = async (raw: string) => {
    const question = raw.trim();
    if (!question || sending) return;
    if (!token) {
      setError('Sign in to ask the SmartAdvisor guide.');
      return;
    }

    setError(null);
    setInput('');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: 'user', content: question },
    ]);
    setSending(true);
    try {
      const res = await api.askAssistant(token, question);
      setMessages((prev) => [
        ...prev,
        { id: `a-${Date.now()}`, role: 'assistant', content: res.answer },
      ]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'SmartAdvisor AI is unavailable right now. Please try again.'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="portal-drawer-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: PORTAL_EASE }}
          onClick={onClose}
        >
          <motion.aside
            className="portal-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="SmartAdvisor AI Guide"
            initial={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            animate={prefersReduced ? { opacity: 1 } : { x: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { x: '100%' }}
            transition={
              prefersReduced
                ? { duration: 0.15 }
                : { type: 'spring', duration: 0.42, bounce: 0 }
            }
            onClick={(e) => e.stopPropagation()}
          >
            <div className="portal-drawer-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="portal-drawer-icon">
                  <CrestGuideIcon size={18} strokeWidth={1.85} />
                </span>
                <div>
                  <h2 className="crest-card-title">SmartAdvisor AI Guide</h2>
                  <p className="crest-subtle">NSU advising policy assistant</p>
                </div>
              </div>
              <motion.button
                type="button"
                whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                className="crest-circle-btn"
                aria-label="Close AI Guide"
                onClick={onClose}
              >
                <X className="w-4 h-4" />
              </motion.button>
            </div>

            <div ref={scrollRef} className="portal-drawer-body" style={{ gap: 10 }}>
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.18, ease: PORTAL_EASE }}
                  className={`portal-chat-bubble ${msg.role === 'user' ? 'user' : 'bot'}`}
                >
                  {msg.content}
                </motion.div>
              ))}
              {sending && (
                <div
                  className="portal-chat-bubble bot"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}
                >
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking SmartAdvisor rules…</span>
                </div>
              )}
            </div>

            <div className="portal-drawer-foot">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 6,
                  marginBottom: 10,
                }}
              >
                {PORTAL_AI_PROMPTS[portalKind].map((prompt) => (
                  <motion.button
                    key={prompt}
                    type="button"
                    whileTap={sending || prefersReduced ? undefined : { scale: 0.96 }}
                    className="portal-quick-chip"
                    disabled={sending}
                    onClick={() => void ask(prompt)}
                  >
                    {prompt}
                  </motion.button>
                ))}
              </div>

              {error && (
                <div className="crest-banner error" style={{ marginBottom: 8 }}>
                  <span>{error}</span>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void ask(input);
                }}
                style={{ display: 'flex', alignItems: 'center', gap: 8 }}
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask a SmartAdvisor question…"
                  aria-label="Ask SmartAdvisor AI Guide"
                  className="crest-native"
                  style={{ flex: 1, minWidth: 0 }}
                />
                <motion.button
                  type="submit"
                  whileTap={sending || !input.trim() || prefersReduced ? undefined : { scale: 0.96 }}
                  disabled={sending || !input.trim()}
                  className="portal-btn-accent"
                  style={{ padding: '0 14px' }}
                  aria-label="Send message"
                >
                  <Send className="w-4 h-4" />
                </motion.button>
              </form>
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
