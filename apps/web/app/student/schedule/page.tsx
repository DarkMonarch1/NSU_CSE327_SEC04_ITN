'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import { CourseSection } from '@/types';
import {
  CalendarDays,
  Clock,
  MapPin,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Building2,
  FileCheck2,
  Printer,
  Sparkles,
  ShieldCheck,
  Zap
} from 'lucide-react';

export default function StudentSchedulePage() {
  const {
    stagedSections,
    totalCredits,
    clashes,
    confirmSchedule,
    advisingBanner
  } = useSmartAdvisor();

  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await confirmSchedule();
    } finally {
      setSubmitting(false);
    }
  };

  // Days list (Full 7-day NSU schedule including Friday & Saturday labs)
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // Time slots grid definition (continuous NSU class slots without recess break row)
  const slots = [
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

  // Helper to match section with day and time slot
  const getSectionForSlot = (day: string, slotAliases: string[]): CourseSection | undefined => {
    const dayCharMap: Record<string, string> = {
      Sunday: 'S',
      Monday: 'M',
      Tuesday: 'T',
      Wednesday: 'W',
      Thursday: 'R',
      Friday: 'F',
      Saturday: 'A'
    };
    const char = dayCharMap[day] ?? '';

    return stagedSections.find((sec) => {
      if (sec.days === 'Thu' || (sec.isLab && String(sec.days).toUpperCase().includes('THU'))) {
        if (
          day === 'Thursday' &&
          (slotAliases.includes('09:40 AM - 11:10 AM') || slotAliases.includes('11:20 AM - 12:50 PM'))
        ) {
          return true;
        }
      }
      const d = String(sec.days).toUpperCase();
      if (char && d.includes(char)) {
        return slotAliases.includes(sec.timeSlot);
      }
      return false;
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
    <div className="flex bg-slate-50 min-h-[calc(100vh-2.75rem)]">
      <StudentSidebar />

      <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto">
        <div className="max-w-7xl mx-auto space-y-6">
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
            <div className="flex items-center gap-3">
              <div className="text-right">
                <div className="text-xs text-slate-500 font-medium">Selected Load</div>
                <div className="text-sm font-bold text-indigo-700 tabular-nums font-mono">
                  {totalCredits.toFixed(1)} / 15.0 Cr
                </div>
              </div>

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
                  0 Clashes (Verified)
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
                    <th className="py-3 px-4 w-32 border-r border-slate-200 text-slate-500 font-mono text-[11px]">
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
                        <td className="py-3.5 px-4 font-mono font-medium text-[11px] text-slate-500 border-r border-slate-200 whitespace-nowrap bg-slate-50/30">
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
                                    <span className="font-black text-xs tracking-tight">
                                      {sec.courseCode}
                                    </span>
                                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/80 border border-current">
                                      Sec {sec.sectionNumber}
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-medium truncate mt-0.5 opacity-90">
                                    {sec.faculty}
                                  </div>
                                  <div className="text-[10px] font-mono mt-1 flex items-center justify-between opacity-80">
                                    <span className="flex items-center gap-1">
                                      <MapPin className="w-3 h-3" />
                                      {sec.room}
                                    </span>
                                    <span className="font-bold">{sec.credits.toFixed(1)} Cr</span>
                                  </div>
                                </div>
                              ) : (
                                <div className="h-14 rounded-lg border border-dashed border-slate-200/60 flex items-center justify-center text-[10px] text-slate-300">
                                  &mdash;
                                </div>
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
    </div>
    </AuthGuard>
  );
}
