'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSmartAdvisor, getTheoryLabPartner } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import {
  api,
  toCourseSection,
  resolveNsuCredits,
  resolveTuitionRatePerCredit,
  resolveBillableCredits,
  NSU_FIXED_SEMESTER_FEES,
  formatBdt,
  formatTimeRange,
  EnrichedApiSection
} from '@/lib/api';
import { CourseSection } from '@/types';
import { formatNsuSchedule, nsuDayCodes } from '@/lib/schedule-display';
import { downloadAdvisedSlipPdf } from '@/lib/advised-slip-pdf';
import {
  CalendarDays,
  Clock,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  FileCheck2,
  Printer,
  Sparkles,
  ShieldCheck,
  Zap,
  Search,
  Plus,
  X,
  Loader2
} from 'lucide-react';

interface SlotDef {
  label: string;
  id: string;
  aliases: string[];
}

// Days list (Full 7-day NSU schedule including Friday & Saturday labs)
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const DAY_TO_API_DAY: Record<string, string> = {
  Sunday: 'Sun',
  Monday: 'Mon',
  Tuesday: 'Tue',
  Wednesday: 'Wed',
  Thursday: 'Thu',
  Friday: 'Fri',
  Saturday: 'Sat'
};

// Time slots grid definition (continuous NSU class slots without recess break row)
const SLOTS: SlotDef[] = [
  { label: '08:00 AM - 09:30 AM', id: '08:00 AM - 09:30 AM', aliases: ['08:00 AM - 09:30 AM'] },
  { label: '09:40 AM - 11:10 AM', id: '09:40 AM - 11:10 AM', aliases: ['09:40 AM - 11:10 AM'] },
  { label: '11:20 AM - 12:50 PM', id: '11:20 AM - 12:50 PM', aliases: ['11:20 AM - 12:50 PM'] },
  {
    label: '01:00 PM - 02:30 PM',
    id: '01:00 PM - 02:30 PM',
    aliases: ['01:00 PM - 02:30 PM', '01:20 PM - 02:50 PM']
  },
  { label: '02:40 PM - 04:10 PM', id: '02:40 PM - 04:10 PM', aliases: ['02:40 PM - 04:10 PM'] },
  { label: '04:20 PM - 05:50 PM', id: '04:20 PM - 05:50 PM', aliases: ['04:20 PM - 05:50 PM'] }
];

function clockLabelToMinutes(label: string): number | null {
  const match = label.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return null;
  let hours = Number(match[1]) % 12;
  if (/pm/i.test(match[3])) hours += 12;
  return hours * 60 + Number(match[2]);
}

function slotTimeRanges(slot: SlotDef): { start: number; end: number }[] {
  return [slot.label, ...slot.aliases]
    .map((label) => {
      const parts = label.split(/\s*-\s*/);
      if (parts.length !== 2) return null;
      const start = clockLabelToMinutes(parts[0]);
      const end = clockLabelToMinutes(parts[1]);
      return start !== null && end !== null ? { start, end } : null;
    })
    .filter((range): range is { start: number; end: number } => Boolean(range));
}

function matchesSlotCell(section: EnrichedApiSection, day: string, slot: SlotDef): boolean {
  const apiDay = DAY_TO_API_DAY[day];
  if (!apiDay) return false;
  const dayCode = nsuDayCodes(apiDay).values().next().value as string | undefined;
  const ranges = slotTimeRanges(slot);

  return (section.meetings ?? []).some((meeting) => {
    const meetsOnDay = dayCode ? nsuDayCodes(meeting.days).has(dayCode) : false;
    if (!meetsOnDay) return false;
    return ranges.some(
      (range) => meeting.startMinutes === range.start && meeting.endMinutes === range.end
    );
  });
}

async function fetchAllTermSections(): Promise<EnrichedApiSection[]> {
  const all: EnrichedApiSection[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await api.listSectionsPaginated({
      term: '271',
      page,
      limit: 500,
      includeArchived: false
    });
    all.push(...(res.items ?? []));
    totalPages = Math.max(1, res.totalPages ?? 1);
    page += 1;
  } while (page <= totalPages && page <= 20);
  return all;
}

export default function StudentSchedulePage() {
  const { session } = useAuth();
  const {
    student,
    stagedSections,
    totalCredits,
    clashes,
    stageSection,
    confirmSchedule,
    advisingBanner,
    receipt
  } = useSmartAdvisor();
  const maxCredits = session?.maxCredits ?? student.maxCredits ?? 14;
  const earnedCredits = student.creditsCompleted;
  const capMessage = session?.customMaxCredits !== null && session?.customMaxCredits !== undefined
    ? `At your ${maxCredits}-credit Admin-set cap...`
    : earnedCredits >= 100
    ? `At your ${maxCredits}-credit senior cap (100+ credits)...`
    : student.cgpa >= 3.5 && earnedCredits < 100
    ? `At your ${maxCredits}-credit merit cap (CGPA ≥ 3.50)...`
    : `At your ${maxCredits}-credit semester cap...`;

  const [submitting, setSubmitting] = useState(false);
  const [showSlip, setShowSlip] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('slip') === '1') setShowSlip(true);
  }, []);

  const slipSections = stagedSections.length > 0 ? stagedSections : receipt?.sections ?? [];
  const slipTransactionId = receipt?.transactionId ?? `#RDS-TXN-271-${student.id}`;
  const slipRatePerCredit =
    receipt?.tuition?.ratePerCredit ??
    session?.tuitionRatePerCredit ??
    resolveTuitionRatePerCredit(student.id);
  const slipAcademicCredits = Number(
    slipSections
      .reduce((sum, section) => sum + resolveNsuCredits(section.courseCode, section.credits), 0)
      .toFixed(2)
  );
  const slipBillableCredits = Number(
    slipSections
      .reduce(
        (sum, section) =>
          sum + resolveBillableCredits(resolveNsuCredits(section.courseCode, section.credits)),
        0
      )
      .toFixed(2)
  );
  const slipTuitionSubtotal = Math.round(slipBillableCredits * slipRatePerCredit * 100) / 100;
  const slipFixedFees = NSU_FIXED_SEMESTER_FEES;
  const slipFixedFeeSubtotal = slipFixedFees.subtotal;
  const slipGrandTotal = Math.round((slipTuitionSubtotal + slipFixedFeeSubtotal) * 100) / 100;

  // Interactive slot picker state
  const [slotModal, setSlotModal] = useState<{ day: string; slot: SlotDef } | null>(null);
  const [slotSectionsPool, setSlotSectionsPool] = useState<EnrichedApiSection[] | null>(null);
  const [slotLoading, setSlotLoading] = useState(false);
  const [slotError, setSlotError] = useState<string | null>(null);
  const loadingPoolRef = useRef(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await confirmSchedule();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadSlipPdf = () => {
    const batchCode = session?.batchCode ?? student.id.slice(0, 3);
    const batchLabel = `${
      session?.batchLabel ?? `Batch ${batchCode}`
    }${session?.academicSystemLabel ? ` - ${session.academicSystemLabel}` : ''}`;
    try {
      downloadAdvisedSlipPdf({
        studentName: student.name,
        studentId: student.id,
        batchLabel,
        programName: session?.programName ?? student.program,
        termLabel: 'Spring 2027 (Term 271)',
        transactionId: slipTransactionId,
        ratePerCredit: slipRatePerCredit,
        academicCredits: slipAcademicCredits,
        billableCredits: slipBillableCredits,
        tuitionSubtotal: slipTuitionSubtotal,
        fixedFees: {
          computerLabFee: slipFixedFees.computerLabFee,
          libraryFee: slipFixedFees.libraryFee,
          studentActivityFee: slipFixedFees.studentActivityFee,
          subtotal: slipFixedFeeSubtotal
        },
        grandTotal: slipGrandTotal,
        courses: slipSections.map((section) => ({
          code: section.courseCode,
          title: section.courseTitle,
          section: section.sectionNumber,
          faculty: section.faculty,
          room: section.room || 'TBA',
          days: section.days,
          time: section.timeSlot,
          credits: resolveNsuCredits(section.courseCode, section.credits)
        }))
      });
    } catch {
      // Fallback to the browser print dialog when PDF generation is blocked.
      window.print();
    }
  };

  const openSlotPicker = (day: string, slot: SlotDef) => {
    setSlotModal({ day, slot });
    setSlotError(null);
    if (slotSectionsPool || loadingPoolRef.current) return;

    loadingPoolRef.current = true;
    setSlotLoading(true);
    void (async () => {
      try {
        const items = await fetchAllTermSections();
        setSlotSectionsPool(items);
      } catch (err) {
        setSlotError(err instanceof Error ? err.message : 'Could not load Term 271 sections.');
      } finally {
        loadingPoolRef.current = false;
        setSlotLoading(false);
      }
    })();
  };

  const clearedCodes = useMemo(
    () => new Set(student.clearedCourses.map((c) => c.code.toUpperCase())),
    [student.clearedCourses]
  );

  const slotMatches = useMemo(() => {
    if (!slotModal || !slotSectionsPool) return [];
    return slotSectionsPool
      .filter((sec) => {
        if (sec.isArchived) return false;
        const seats = sec.availableSeats ?? sec.capacity - sec.enrolled;
        if (seats <= 0) return false;
        return matchesSlotCell(sec, slotModal.day, slotModal.slot);
      })
      .sort(
        (a, b) =>
          a.courseCode.localeCompare(b.courseCode) || a.sectionNo.localeCompare(b.sectionNo)
      );
  }, [slotModal, slotSectionsPool]);

  const handleStageFromSlot = (sec: EnrichedApiSection) => {
    const mapped = toCourseSection(sec);
    const staged = stageSection(mapped);
    if (staged) setSlotModal(null);
  };

  const days = DAYS;
  const slots = SLOTS;

  // Helper to match section with day and time slot
  const getSectionForSlot = (day: string, slotAliases: string[]): CourseSection | undefined => {
    const dayCode = nsuDayCodes(DAY_TO_API_DAY[day]).values().next().value as string | undefined;

    return stagedSections.find((sec) => {
      return Boolean(dayCode && nsuDayCodes(sec.days).has(dayCode)) && slotAliases.includes(sec.timeSlot);
    });
  };

  const getCourseBadgeColor = (courseCode: string) => {
    if (courseCode.startsWith('CSE 327')) return 'bg-indigo-50 border-indigo-200 text-indigo-900';
    if (courseCode.startsWith('CSE 311')) return 'bg-teal-50 border-teal-200 text-teal-900';
    if (courseCode.startsWith('MAT')) return 'bg-amber-50 border-amber-200 text-amber-900';
    if (courseCode.startsWith('CSE 331')) return 'bg-sky-50 border-sky-200 text-sky-900';
    return 'bg-purple-50 border-purple-200 text-purple-900';
  };

  return (
    <AuthGuard allowedRole="student">
    <div className="flex w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
      <StudentSidebar />

      <main className="flex-1 min-w-0 w-full p-3 pb-20 sm:p-6 sm:pb-20 lg:p-8 lg:pb-20 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs font-semibold text-indigo-800 dark:border-indigo-900 dark:bg-indigo-950/40 dark:text-indigo-200">
            {capMessage} your Auto-Advisor plan is limited to {maxCredits} credits per semester.
          </div>
          {advisingBanner && (
            <div
              className={`rounded-xl px-4 py-3 border text-xs font-medium shadow-sm ${
                advisingBanner.type === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-800'
                  : advisingBanner.type === 'warning'
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              {advisingBanner.message}
            </div>
          )}
          {/* Top Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Link
                  href="/student/dashboard"
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 hover:text-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                </Link>
                <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                  Weekly Timetable Planner
                </h1>
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Spring 2027 (Term 271)
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Seven-Day Schedule Grid (Sun&ndash;Sat) &bull; Conflict-free optimization engine
              </p>
            </div>

            {/* Action Bar */}
            <div className="flex items-center flex-wrap gap-3">
              <div className="text-right">
                <div className="text-xs text-slate-500 font-medium">Selected Load</div>
                <div className="text-sm font-bold text-indigo-700 tabular-nums font-mono">
                  {totalCredits.toFixed(1)} / {maxCredits.toFixed(1)} Cr
                </div>
              </div>

              <button
                type="button"
                disabled={slipSections.length === 0}
                onClick={() => setShowSlip(true)}
                className="py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-700 text-xs font-bold shadow-sm transition-all flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <Printer className="w-4 h-4" />
                <span>Download / Print Advised Slip &amp; Fee Summary</span>
              </button>

              <button
                type="button"
                disabled={submitting || stagedSections.length === 0 || clashes.length > 0}
                onClick={handleConfirm}
                className="py-2.5 px-5 rounded-xl bg-nsu-teal hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:cursor-not-allowed"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{submitting ? 'Confirming...' : `Confirm Schedule (${totalCredits.toFixed(1)} Cr)`}</span>
              </button>
            </div>
          </div>

          {/* Final Exam Clash Checker (NSU Slot 1,3,5 & Slot 2,4,6 Rule) */}
          {(() => {
            const getSlot = (timeStr?: string): number | null => {
              if (!timeStr) return null;
              const t = timeStr.toUpperCase();
              if (t.includes('8:00')) return 1;
              if (t.includes('9:40')) return 2;
              if (t.includes('11:20')) return 3;
              if (t.includes('1:00') || t.includes('13:00')) return 4;
              if (t.includes('2:40') || t.includes('14:40')) return 5;
              if (t.includes('4:20') || t.includes('16:20')) return 6;
              return null;
            };
            const groups: Record<string, string[]> = {};
            stagedSections.forEach((sec) => {
              const slot = getSlot(sec.timeSlot ?? (sec as { startTime?: string }).startTime);
              if (!slot) return;
              const examGroup = slot % 2 === 1 ? 'Slots 1, 3, 5' : 'Slots 2, 4, 6';
              const dayKey = Array.isArray(sec.days) ? sec.days.join('/') : (sec.days || 'Scheduled');
              const key = `${dayKey}::${examGroup}`;
              groups[key] = groups[key] ?? [];
              groups[key].push(`${sec.courseCode} (Slot ${slot})`);
            });
            const sameDayWarnings = Object.entries(groups).filter(([, list]) => list.length > 1);
            return sameDayWarnings.length > 0 ? (
              <div className="rounded-xl border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-700 dark:bg-red-950/40 dark:text-red-200">
                <div className="text-sm font-bold">Final Exam Same-Day Alert</div>
                <ul className="mt-1 list-disc pl-5 text-xs space-y-0.5">
                  {sameDayWarnings.map(([key, list]) => {
                    const [dayLabel] = key.split('::');
                    return (
                      <li key={key}>
                        <span className="font-semibold">{dayLabel}:</span> {list.join(', ')} fall on the same final exam day.
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : stagedSections.length > 0 ? (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-300">
                ✓ Final Exam Clash Checker: No same-day final exam conflicts (Slot 1,3,5 / Slot 2,4,6 rule).
              </div>
            ) : null;
          })()}

          {/* Contact Hours & Campus Transition Telemetry Card */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-teal-50 text-teal-600">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500 font-medium">Weekly Contact Hours</div>
                <div className="text-base font-bold text-slate-900 tabular-nums">
                  {(totalCredits * 1.5).toFixed(1)} Hours / Week
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-600">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500 font-medium">Campus Building Transitions</div>
                <div className="text-base font-bold text-slate-900">SAC &amp; NAC (10m Walk)</div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-white border border-slate-200 shadow-sm flex items-center gap-3">
              <div className="p-2.5 rounded-lg bg-emerald-50 text-emerald-600">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs text-slate-500 font-medium">Clash Validation Status</div>
                <div className="text-base font-bold text-emerald-700 flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" />
                  {clashes.length > 0 ? `${clashes.length} Clashes` : '0 Clashes (Verified)'}
                </div>
              </div>
            </div>
          </div>

          {/* Full 7-Day Weekly Timetable Grid */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left min-w-[980px]">
                <thead>
                  <tr className="bg-slate-100/80 text-slate-700 text-xs font-bold uppercase tracking-wider border-b border-slate-200">
                    <th className="py-3 px-4 w-32 sticky left-0 z-20 bg-slate-100 border-r border-slate-200 text-slate-500 font-mono text-[11px]">
                      Time Slot
                    </th>
                    {days.map((day) => (
                      <th key={day} className="py-3 px-4 text-center border-r border-slate-200 last:border-r-0">
                        {day}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-xs">
                  {slots.map((slot) => (
                      <tr key={slot.id} className="hover:bg-slate-50/50 transition-colors">
                        {/* Time Slot Label */}
                        <td className="py-3.5 px-4 font-mono font-medium text-[11px] text-slate-500 border-r border-slate-200 whitespace-nowrap bg-white sticky left-0 z-10">
                          {slot.label}
                        </td>

                        {/* Day Columns */}
                        {days.map((day) => {
                          const sec = getSectionForSlot(day, slot.aliases);

                          return (
                            <td
                              key={day}
                              className="py-2 px-3 border-r border-slate-200 last:border-r-0 align-top min-w-[140px]"
                            >
                              {sec ? (
                                <div
                                  className={`p-2.5 rounded-xl border shadow-xs transition-transform hover:scale-[1.02] ${getCourseBadgeColor(
                                    sec.courseCode
                                  )}`}
                                >
                                  <div className="flex items-center justify-between">
                                    <span className="font-mono font-black text-xs tracking-tight tabular-nums">
                                      {sec.courseCode}
                                    </span>
                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/80 border border-current">
                                      Sec {sec.sectionNumber}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-medium truncate mt-0.5 opacity-90">
                                    {sec.faculty}
                                  </div>
                                  <div className="text-[10px] font-mono mt-1 opacity-80">
                                    {formatNsuSchedule(sec.days, sec.timeSlot)}
                                  </div>
                                  <div className="text-[10px] font-mono mt-1 flex items-center justify-between opacity-80">
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
                                      {sec.room}
                                    </span>
                                    <span className="font-mono font-bold tabular-nums">{sec.credits.toFixed(1)} Cr</span>
                                  </div>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openSlotPicker(day, slot)}
                                  title={`Browse ${day} ${slot.label} sections`}
                                  aria-label={`Browse available sections for ${day} ${slot.label}`}
                                  className="group w-full h-14 rounded-lg border border-dashed border-slate-200/70 hover:border-nsu-teal hover:bg-teal-50/60 transition-colors flex items-center justify-center text-[10px] text-slate-300 hover:text-teal-700 cursor-pointer"
                                >
                                  <span className="group-hover:hidden">&mdash;</span>
                                  <span className="hidden group-hover:flex items-center gap-1 font-semibold">
                                    <Search className="w-3 h-3" />
                                    Browse Slot
                                  </span>
                                </button>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </main>

      {/* Slot Picker Modal */}
      {slotModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setSlotModal(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 dark:border dark:border-slate-800 rounded-2xl shadow-xl w-[95vw] max-w-3xl max-h-[88vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-nsu-teal" />
                  {slotModal.day} &bull; {slotModal.slot.label}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Available Term 271 sections in this exact slot (open seats only)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlotModal(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close slot picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-2.5">
              {slotLoading ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-slate-500 text-xs">
                  <Loader2 className="w-5 h-5 animate-spin text-nsu-teal" />
                  Loading Term 271 sections...
                </div>
              ) : slotError ? (
                <div className="py-8 text-center text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4">
                  {slotError}
                </div>
              ) : slotMatches.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  No open-seat sections are scheduled in this exact day and time slot.
                </div>
              ) : (
                slotMatches.map((sec) => {
                  const missingPrereqs = (sec.prerequisiteCodes ?? []).filter(
                    (code) => !clearedCodes.has(code.toUpperCase())
                  );
                  const available = sec.availableSeats ?? Math.max(0, sec.capacity - sec.enrolled);
                  const credits = resolveNsuCredits(sec.courseCode, sec.credits);
                  const isStaged = stagedSections.some((s) => s.id === sec.id);
                  const targetCode = sec.courseCode.trim().toUpperCase();
                  const partnerCode = getTheoryLabPartner(targetCode);
                  const switchTarget =
                    !isStaged &&
                    (stagedSections.some(
                      (s) => s.courseCode.trim().toUpperCase() === targetCode
                    ) ||
                      Boolean(
                        partnerCode &&
                          stagedSections.some(
                            (s) => s.courseCode.trim().toUpperCase() === partnerCode
                          )
                      ));
                  const meeting = sec.meetings?.[0];
                  const scheduleLabel = meeting
                    ? formatNsuSchedule(
                        meeting.days,
                        formatTimeRange(meeting.startMinutes, meeting.endMinutes)
                      )
                    : 'TBA';

                  return (
                    <div
                      key={sec.id}
                      className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                        isStaged
                          ? 'border-teal-200 bg-teal-50/40'
                          : 'border-slate-200 bg-slate-50/60'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-xs text-slate-900 tabular-nums">{sec.courseCode}</span>
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                            Sec {sec.sectionNo}
                          </span>
                          <span className="font-mono text-[10px] font-semibold text-indigo-700 tabular-nums">
                            {credits.toFixed(1)} Cr
                          </span>
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                            {sec.department}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600 truncate">{sec.courseTitle}</div>
                        <div className="text-[10px] text-slate-500 flex items-center gap-2 flex-wrap font-mono">
                          <span>{sec.instructor || 'TBA'}</span>
                          <span>&bull;</span>
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3 h-3" />
                            {meeting?.room || 'TBA'}
                          </span>
                          <span>&bull;</span>
                          <span>{scheduleLabel}</span>
                          <span>&bull;</span>
                          <span className="text-emerald-700 font-semibold">{available} seats open</span>
                        </div>
                        {missingPrereqs.length > 0 ? (
                          <div className="text-[10px] font-semibold text-amber-800 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            Missing prerequisite{missingPrereqs.length > 1 ? 's' : ''}:{' '}
                            {missingPrereqs.join(', ')}
                          </div>
                        ) : (
                          <div className="text-[10px] font-semibold text-emerald-700 inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" />
                            Prerequisites met
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        disabled={missingPrereqs.length > 0 || isStaged}
                        onClick={() => handleStageFromSlot(sec)}
                        className={`shrink-0 px-3 py-2 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 ${
                          isStaged
                            ? 'bg-teal-100 text-teal-800 cursor-default'
                            : missingPrereqs.length > 0
                            ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                            : 'bg-nsu-navy hover:bg-nsu-teal text-white cursor-pointer shadow-sm'
                        }`}
                      >
                        {isStaged ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Staged
                          </>
                        ) : switchTarget ? (
                          <>
                            <ArrowRight className="w-3.5 h-3.5" />
                            Switch to Sec {sec.sectionNo}
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" />
                            Stage
                          </>
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Printable Advised Slip & Fee Summary */}
      {showSlip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          onClick={() => setShowSlip(false)}
        >
          <div
            id="advised-slip"
            className="bg-white rounded-2xl shadow-xl w-[95vw] max-w-4xl max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-slate-900 text-base flex items-center gap-2">
                  <Printer className="w-4 h-4 text-nsu-teal" />
                  Advised Slip &amp; Fee Summary
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {student.name} &bull; {student.id} &bull; Spring 2027 &bull; Term 271
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSlip(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close advised slip"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Student Name</div>
                  <div className="font-bold text-slate-900 mt-0.5">{student.name}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">10-Digit NSU ID</div>
                  <div className="font-bold text-slate-900 font-mono tabular-nums mt-0.5">{student.id}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Batch</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {session?.batchLabel ??
                      `Batch ${session?.batchCode ?? student.id.slice(0, 3)}`}
                    {session?.academicSystemLabel ? ` • ${session.academicSystemLabel}` : ''}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Program</div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {session?.programName ?? student.program}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Term</div>
                  <div className="font-bold text-slate-900 mt-0.5">Spring 2027 &bull; Term 271</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Transaction Receipt</div>
                  <div className="font-bold text-emerald-700 font-mono mt-0.5">{slipTransactionId}</div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-[11px] border-collapse min-w-[820px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700 uppercase tracking-wider text-[10px]">
                      <th className="py-2.5 px-3 font-bold">Code</th>
                      <th className="py-2.5 px-3 font-bold">Title</th>
                      <th className="py-2.5 px-3 font-bold">Section</th>
                      <th className="py-2.5 px-3 font-bold">Faculty</th>
                      <th className="py-2.5 px-3 font-bold">Room</th>
                      <th className="py-2.5 px-3 font-bold">Days</th>
                      <th className="py-2.5 px-3 font-bold">Time</th>
                      <th className="py-2.5 px-3 font-bold text-right">Credits</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {slipSections.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-6 px-3 text-center text-slate-400">
                          No advised courses yet. Stage sections or confirm your schedule first.
                        </td>
                      </tr>
                    ) : (
                      slipSections.map((section) => {
                        const credits = resolveNsuCredits(section.courseCode, section.credits);
                        return (
                          <tr key={section.id} className="hover:bg-slate-50/70">
                            <td className="py-2.5 px-3 font-mono font-bold text-slate-900 tabular-nums">
                              {section.courseCode}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">{section.courseTitle}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700">
                              {section.sectionNumber}
                            </td>
                            <td className="py-2.5 px-3 text-slate-700">{section.faculty}</td>
                            <td className="py-2.5 px-3 font-mono text-slate-700">{section.room || 'TBA'}</td>
                            <td className="py-2.5 px-3 font-mono font-semibold text-slate-800">
                              {section.days || '—'}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-slate-700">{section.timeSlot || 'TBA'}</td>
                            <td className="py-2.5 px-3 font-mono font-bold text-right text-indigo-700 tabular-nums">
                              <div>{credits.toFixed(1)}</div>
                              {credits === 0 && (
                                <div className="text-[9px] font-semibold text-amber-700 whitespace-nowrap">
                                  Billed as 1.0 Cr Lab*
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-2">
                <div className="font-bold text-emerald-900 uppercase tracking-wider text-[10px]">
                  Fee Breakdown
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono tabular-nums">
                  <span>Academic Credits (toward degree &amp; cap)</span>
                  <span className="font-bold">{slipAcademicCredits.toFixed(1)} Cr</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono tabular-nums">
                  <span>
                    Billable Credits &times; Rate ({formatBdt(slipRatePerCredit)})
                  </span>
                  <span className="font-bold">
                    {slipBillableCredits.toFixed(1)} Cr &times; {formatBdt(slipRatePerCredit)} ={' '}
                    {formatBdt(slipTuitionSubtotal)}
                  </span>
                </div>
                <div className="h-px bg-emerald-200" />
                <div className="font-bold text-emerald-900 uppercase tracking-wider text-[10px]">
                  Mandatory Fixed Semester Fees
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono tabular-nums">
                  <span>Computer Lab Fee</span>
                  <span>{formatBdt(slipFixedFees.computerLabFee)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono tabular-nums">
                  <span>Library Fee</span>
                  <span>{formatBdt(slipFixedFees.libraryFee)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono tabular-nums">
                  <span>Student Activity Fee</span>
                  <span>{formatBdt(slipFixedFees.studentActivityFee)}</span>
                </div>
                <div className="flex items-center justify-between gap-3 text-emerald-900 font-mono font-bold tabular-nums">
                  <span>Fixed Semester Fee Subtotal</span>
                  <span>{formatBdt(slipFixedFeeSubtotal)}</span>
                </div>
                <div className="h-px bg-emerald-200" />
                <div className="flex items-center justify-between gap-3 text-emerald-950 font-bold">
                  <span>Total Semester Payable (Grand Total)</span>
                  <span className="font-mono tabular-nums text-sm">
                    {formatBdt(slipGrandTotal)}
                  </span>
                </div>
                <div className="text-[10px] text-emerald-800">
                  * 0.0 Cr labs stay 0.0 academic credit but are billed as 1.0 Cr lab for tuition.
                  Per-credit rate for {slipBatchDisplay(session?.batchCode ?? student.id.slice(0, 3))}:{' '}
                  {slipRatePerCredit < 8000 ? '6,500 BDT (batch < 253)' : '8,000 BDT (batch ≥ 253)'}.
                  Fixed Semester Fees: 3,500 + 2,500 + 3,500 = 9,500 BDT.
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSlip(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print
              </button>
              <button
                type="button"
                onClick={handleDownloadSlipPdf}
                className="px-4 py-2 rounded-lg bg-nsu-teal hover:bg-teal-700 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Download PDF
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </AuthGuard>
  );
}

function slipBatchDisplay(batchCode: string | undefined): string {
  return batchCode ? `Batch ${batchCode}` : 'your intake';
}
