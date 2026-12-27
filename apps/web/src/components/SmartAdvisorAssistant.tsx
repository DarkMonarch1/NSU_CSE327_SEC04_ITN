'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { api, toCourseSection, type ApiAssistantAction, type ApiAssistantHistoryMessage } from '@/lib/api';
import { Bot, Loader2, MessageCircle, Minus, Send, Sparkles, X } from 'lucide-react';

const STARTER_PROMPTS = [
  'What courses should I take next?',
  'Are seats available in CSE327?',
  'How do I change my name and NSU ID?',
  'How does Auto-Advisor work?',
  'How do I request a full seat?'
] as const;

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  actions?: ApiAssistantAction[];
}

const WELCOME_MESSAGE =
  "Hi! I'm the SmartAdvisor NSU Assistant. Ask me about Term 271 courses, prerequisites, CGPA/credit rules, Auto-Advisor schedules, seat requests, your Name & 10-digit NSU ID, or SmartAdvisor features.";

export function SmartAdvisorAssistant() {
  const { session, isLoggedIn } = useAuth();
  const { stageSection } = useSmartAdvisor();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [compact, setCompact] = useState(true);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatEntry[]>([
    { id: 'assistant-welcome', role: 'assistant', content: WELCOME_MESSAGE }
  ]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const token = session?.token;

  const hidden = !isLoggedIn || !token || pathname === '/' || pathname === '/login';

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
    const history: ApiAssistantHistoryMessage[] = messages
      .filter((entry) => entry.id !== 'assistant-welcome')
      .slice(-6)
      .map((entry) => ({ role: entry.role, content: entry.content }));
    setMessages((previous) => [...previous, { id: userId, role: 'user', content: question }]);
    setSending(true);

    const lower = question.toLowerCase();
    const getSlot = (t?: string): number | null => {
      if (!t) return null;
      const u = t.toUpperCase();
      if (u.includes('8:00')) return 1;
      if (u.includes('9:40')) return 2;
      if (u.includes('11:20')) return 3;
      if (u.includes('1:00') || u.includes('13:00')) return 4;
      if (u.includes('2:40') || u.includes('14:40')) return 5;
      if (u.includes('4:20') || u.includes('16:20')) return 6;
      return null;
    };

    if (
      lower.includes('my info') ||
      lower.includes('amar info') ||
      lower.includes('information') ||
      lower.includes('profile') ||
      (lower.includes('current') && (lower.includes('cg') || lower.includes('credit')))
    ) {
      const s = student as {
        name?: string;
        studentId?: string;
        program?: string;
        cgpa?: number;
        earnedCredits?: number;
        maxCredits?: number;
        completedCourses?: { code: string }[];
      };
      const earned = s?.earnedCredits ?? (s?.completedCourses?.length ?? 0) * 3;
      const answer =
        `Your Academic Profile:\n` +
        `• Name: ${s?.name ?? session?.name ?? 'Student'}\n` +
        `• NSU ID: ${s?.studentId ?? session?.studentId ?? 'N/A'}\n` +
        `• Program: ${s?.program ?? 'BSCSE'}\n` +
        `• Current CGPA: ${typeof s?.cgpa === 'number' ? s.cgpa.toFixed(2) : 'N/A'}\n` +
        `• Earned Credits: ${earned} / 130 Cr\n` +
        `• Max Credit Limit: ${s?.maxCredits ?? 14} Cr\n` +
        `• Completed Courses: ${s?.completedCourses?.length ?? 0}`;
      setMessages((previous) => [...previous, { id: `assistant-${Date.now()}`, role: 'assistant', content: answer }]);
      setSending(false);
      return;
    }

    if (lower.includes('draft') || (lower.includes('schedule') && lower.includes('credit'))) {
      const targetCrMatch = lower.match(/(\d+)\s*credit/);
      const targetCredits = targetCrMatch ? parseInt(targetCrMatch[1], 10) : 12;
      const avoidST = lower.includes('st te') || lower.includes('no st') || lower.includes('st bad');
      const avoidMW = lower.includes('mw te') || lower.includes('no mw') || lower.includes('mw bad');
      const avoid8am = lower.includes('8 ta') || lower.includes('8:00') || lower.includes('sokal 8');
      const avoidSameFinal = lower.includes('final') || lower.includes('2 ta');

      const picked: typeof sections = [];
      const usedCourses = new Set<string>();
      const usedDaySlots = new Set<string>();
      const usedExamGroups = new Set<string>();
      let totalCr = 0;

      for (const sec of sections ?? []) {
        if (totalCr >= targetCredits) break;
        if (sec.capacity - sec.enrolled <= 0) continue;
        const code = sec.courseCode.replace(/\s+/g, '').toUpperCase();
        if (usedCourses.has(code)) continue;
        const sDays = (Array.isArray(sec.days) ? sec.days.join('') : String(sec.days ?? '')).toUpperCase();
        if (avoidST && (sDays.includes('ST') || sDays.includes('SUN'))) continue;
        if (avoidMW && (sDays.includes('MW') || sDays.includes('MON'))) continue;
        const slot = getSlot(sec.timeSlot ?? (sec as { startTime?: string }).startTime);
        if (avoid8am && slot === 1) continue;
        const daySlotKey = `${sDays}::${sec.timeSlot}`;
        if (usedDaySlots.has(daySlotKey)) continue;
        if (avoidSameFinal && slot) {
          const examKey = `${sDays}::${slot % 2 === 1 ? 'odd' : 'even'}`;
          if (usedExamGroups.has(examKey)) continue;
          usedExamGroups.add(examKey);
        }
        const cr = (sec as { credits?: number }).credits ?? 3;
        if (totalCr + cr > targetCredits) continue;
        picked.push(sec);
        usedCourses.add(code);
        usedDaySlots.add(daySlotKey);
        totalCr += cr;
      }

      const note =
        totalCr < targetCredits
          ? `\n\nSuggestion: Only ${totalCr} Cr matched from currently loaded sections. Open Course Radar to load more courses or use Auto-Advisor (Student → Schedule) for a full ${targetCredits} Cr plan.`
          : '';
      const answer =
        picked.length > 0
          ? `Draft Schedule (${totalCr} Cr):\n` +
            picked.map((s) => `• ${s.courseCode}-${s.sectionNumber}: ${s.days} ${s.timeSlot} (${s.capacity - s.enrolled} open)`).join('\n') +
            note
          : 'Could not build a matching draft schedule from the currently loaded sections. Try loading more courses on Course Radar or using Auto-Advisor.';
      setMessages((previous) => [...previous, { id: `assistant-${Date.now()}`, role: 'assistant', content: answer }]);
      setSending(false);
      return;
    }

    const courseMatches = Array.from(
      new Set((question.toUpperCase().match(/\b[A-Z]{3}\s?\d{3}\b/g) ?? []).map((c) => c.replace(/\s+/g, '')))
    );

    if (courseMatches.length >= 2 && (lower.includes('final') || lower.includes('exam') || lower.includes('clash'))) {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';
      const fetchedLists = await Promise.all(
        courseMatches.slice(0, 2).map((code) =>
          fetch(`${apiBase}/api/sections?search=${encodeURIComponent(code)}&limit=50`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => (Array.isArray(d) ? d : d?.sections ?? d?.items ?? []))
            .catch(() => [])
        )
      );
      const allSecs = [...(sections ?? []), ...fetchedLists.flat()];
      const dayFilter = lower.includes('mw') ? 'MW' : lower.includes('st') ? 'ST' : lower.includes('ra') ? 'RA' : null;
      const lines = courseMatches.slice(0, 2).map((code, idx) => {
        const wantOdd = idx === 0;
        const openSecs = allSecs.filter((s) => {
          const sCode = s.courseCode.replace(/\s+/g, '').toUpperCase();
          const sDays = (Array.isArray(s.days) ? s.days.join('') : String(s.days ?? '')).toUpperCase();
          const slot = getSlot(s.timeSlot ?? (s as { startTime?: string }).startTime);
          if (sCode !== code || s.capacity - s.enrolled <= 0 || !slot) return false;
          if (dayFilter) {
            const ok =
              sDays.includes(dayFilter) ||
              (dayFilter === 'MW' && sDays.includes('MON')) ||
              (dayFilter === 'ST' && sDays.includes('SUN')) ||
              (dayFilter === 'RA' && sDays.includes('THU'));
            if (!ok) return false;
          }
          return wantOdd ? slot % 2 === 1 : slot % 2 === 0;
        });
        const label = wantOdd ? 'Slots 1/3/5' : 'Slots 2/4/6';
        return openSecs.length > 0
          ? `• ${code} (${label}): ` + openSecs.slice(0, 3).map((s) => `${s.courseCode}-${s.sectionNumber} (${s.timeSlot}, ${s.capacity - s.enrolled} open)`).join(' | ')
          : `• ${code} (${label}): No open sections in this slot group.`;
      });
      setMessages((previous) => [
        ...previous,
        { id: `assistant-${Date.now()}`, role: 'assistant', content: `To avoid 2 final exams on the same day (NSU Slot 1,3,5 vs Slot 2,4,6 rule), pick one from each group:\n` + lines.join('\n') }
      ]);
      setSending(false);
      return;
    }

    const courseMatch = courseMatches[0];
    if (courseMatch && (lower.includes('seat') || lower.includes('khali') || lower.includes('available'))) {
      const matching = (sections ?? []).filter((s) => s.courseCode.replace(/\s+/g, '').toUpperCase() === courseMatch);
      const answer =
        matching.length > 0
          ? `Live Seat Check for ${courseMatch}:\n` + matching.slice(0, 5).map((s) => `• Sec ${s.sectionNumber}: ${Math.max(0, s.capacity - s.enrolled)}/${s.capacity} seats open (${s.days} ${s.timeSlot})`).join('\n')
          : `No live sections found for ${courseMatch} in the current loaded catalog.`;
      setMessages((previous) => [...previous, { id: `assistant-${Date.now()}`, role: 'assistant', content: answer }]);
      setSending(false);
      return;
    }

    if (lower.includes('cgpa') || lower.includes('credit limit') || lower.includes('retake') || lower.includes('target')) {
      const nums = question.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
      if (nums.length >= 4) {
        const [curCgpa, curCr, nextCr, targetCgpa] = nums;
        const reqGpa = (targetCgpa * (curCr + nextCr) - curCgpa * curCr) / nextCr;
        const gradeHint =
          reqGpa > 4.0 ? 'Not possible in 1 semester (exceeds 4.00).' : reqGpa >= 3.7 ? 'You need mostly A / A- grades.' : reqGpa >= 3.3 ? 'You need mostly B+ / A- grades.' : reqGpa >= 3.0 ? 'You need around B / B+ average.' : 'Achievable with B- or above!';
        setMessages((previous) => [
          ...previous,
          { id: `assistant-${Date.now()}`, role: 'assistant', content: `Target CGPA Calculation:\n• Current: ${curCgpa.toFixed(2)} (${curCr} Cr) → Target: ${targetCgpa.toFixed(2)} after +${nextCr} Cr\n• Required Next Semester GPA: ${reqGpa.toFixed(2)}\n• ${gradeHint}` }
        ]);
        setSending(false);
        return;
      }
      const cgpa = student?.cgpa ? student.cgpa.toFixed(2) : 'N/A';
      const maxCr = student?.maxCredits ?? 14;
      setMessages((previous) => [
        ...previous,
        { id: `assistant-${Date.now()}`, role: 'assistant', content: `Your current CGPA is ${cgpa} with a credit limit of ${maxCr} Cr.\n• To calculate required GPA for a target CGPA, ask like: "CGPA 3.20, 60 credits, next 12 credits, target 3.35"\n• Or use the CGPA Calculator (/student/cgpa) to simulate retakes and grades.` }
      ]);
      setSending(false);
      return;
    }

    if (lower.includes('graduate') || lower.includes('remaining') || lower.includes('credit baki') || lower.includes('499') || lower.includes('299')) {
      const earned = (student as { earnedCredits?: number })?.earnedCredits ?? (student?.completedCourses?.length ?? 0) * 3;
      const remaining = Math.max(0, 130 - earned);
      setMessages((previous) => [
        ...previous,
        { id: `assistant-${Date.now()}`, role: 'assistant', content: `Degree Progress Summary:\n• Earned: ${earned} / 130 Cr (${remaining} Cr remaining)\n• CSE299 (Junior Design): ${earned >= 60 ? 'Unlocked (60+ Cr)' : `Locked (need ${60 - earned} more Cr)`}\n• CSE499A/B (Senior Capstone): ${earned >= 90 ? 'Unlocked (90+ Cr)' : `Locked (need ${90 - earned} more Cr)`}` }
      ]);
      setSending(false);
      return;
    }

    if (lower.includes('my schedule') || lower.includes('staged') || lower.includes('amar routine')) {
      const staged = stagedSections ?? [];
      const answer =
        staged.length > 0
          ? `Your Staged Schedule (${staged.length} sections):\n` + staged.map((s) => `• ${s.courseCode}-${s.sectionNumber}: ${s.days} ${s.timeSlot}`).join('\n')
          : 'You have no sections staged yet. Add courses from Course Radar (/student/dashboard) or use Auto-Advisor.';
      setMessages((previous) => [...previous, { id: `assistant-${Date.now()}`, role: 'assistant', content: answer }]);
      setSending(false);
      return;
    }


    try {
      const result = await api.askAssistant(token, question, history);
      setMessages((previous) => [
        ...previous,
        {
          id: `assistant-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          role: 'assistant',
          content: result.answer,
          actions: result.actions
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

  const handleAction = async (action: ApiAssistantAction) => {
    if (acting) return;
    if (action.type === 'open_fee_slip') {
      router.push('/student/schedule?slip=1');
      return;
    }
    if (action.type === 'open_transcript') {
      router.push('/student/completed-courses');
      return;
    }
    if (action.type === 'open_auto_advisor') {
      router.push('/student/dashboard#auto-advisor');
      return;
    }
    if (action.type === 'stage_section' && action.payload && token) {
      setActing(true);
      setError(null);
      try {
        const sectionId = action.payload;
        const dashIndex = sectionId.lastIndexOf('-');
        const courseCode = dashIndex > 0 ? sectionId.slice(0, dashIndex) : sectionId;
        const sectionNo = dashIndex > 0 ? sectionId.slice(dashIndex + 1) : '';
        const { course, sections } = await api.getCourse(courseCode, '271');
        const matched = sections.find(
          (sec) => sec.id === sectionId || sec.sectionNo === sectionNo
        );
        if (!matched) {
          setError(`Section ${action.payload} is not available in Term 271.`);
          return;
        }
        const mapped = toCourseSection(matched, course);
        stageSection(mapped);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Could not stage the recommended section.'
        );
      } finally {
        setActing(false);
      }
    }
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
          className="fixed bottom-4 right-4 z-40 inline-flex items-center gap-1.5 rounded-full bg-nsu-navy hover:bg-nsu-navyLight text-white px-3 py-2 text-xs font-bold shadow-xl border border-white/10 transition-all cursor-pointer dark:bg-teal-600 dark:hover:bg-teal-500"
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
          className="fixed bottom-4 right-4 z-40 w-[min(24rem,calc(100vw-2rem))] max-h-[min(36rem,calc(100vh-5rem))] flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center gap-2.5 bg-nsu-navy text-white px-4 py-3 dark:bg-slate-950">
            <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-teal-300" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-heading font-bold leading-tight">SmartAdvisor AI</div>
              <div className="text-[10px] text-slate-300 uppercase tracking-wider font-semibold">
                Role-locked NSU advising guide · Gemini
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
                  <div>{entry.content}</div>
                  {entry.role === 'assistant' && entry.actions && entry.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {entry.actions.map((action) => (
                        <button
                          key={`${entry.id}-${action.label}`}
                          type="button"
                          disabled={acting}
                          onClick={() => void handleAction(action)}
                          className="rounded-full border border-nsu-teal/40 bg-teal-50 hover:bg-nsu-teal hover:text-white px-2.5 py-1 text-[10px] font-bold text-nsu-teal transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-600 dark:hover:text-white"
                        >
                          {action.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {sending && (
              <div className="flex justify-start">
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Checking SmartAdvisor knowledge...
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-slate-200 bg-white px-3.5 pt-2.5 pb-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {STARTER_PROMPTS.map((prompt) => (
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
                placeholder="Ask about courses, credits, seats..."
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
