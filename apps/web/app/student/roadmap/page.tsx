'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Lock, Sparkles, GitBranch } from 'lucide-react';
import { useSmartAdvisor } from '../../../src/store/smartAdvisorStore';
import { useAuth } from '../../../src/hooks/useAuth';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:4000';

interface NsuProgram {
  code: string;
  name: string;
  departmentTab?: string;
  requiredCredits?: number;
  corePrefixes?: string[];
}

interface SequenceRow {
  semester: string;
  courses: { code: string; prereqs?: string[]; note?: string }[];
  credits: number;
}

const BSCSE_SEQUENCE: SequenceRow[] = [
  {
    semester: '1st',
    credits: 8,
    courses: [
      { code: 'CEE110' },
      { code: 'MAT116' },
      { code: 'CSE115+L' },
      { code: 'ENG102' }
    ]
  },
  {
    semester: '2nd',
    credits: 12,
    courses: [
      { code: 'MAT125', prereqs: ['MAT116'] },
      { code: 'MAT120', prereqs: ['MAT116'] },
      { code: 'CSE173', prereqs: ['CSE115'] },
      { code: 'ENG103', prereqs: ['ENG102'] }
    ]
  },
  {
    semester: '3rd',
    credits: 14,
    courses: [
      { code: 'CSE215+L', prereqs: ['CSE173'] },
      { code: 'MAT130', prereqs: ['MAT120'] },
      { code: 'PHY107+L', prereqs: ['MAT120'] },
      { code: 'ENG111', prereqs: ['ENG103'] }
    ]
  },
  {
    semester: '4th',
    credits: 13,
    courses: [
      { code: 'CSE225+L', prereqs: ['CSE215'] },
      { code: 'MAT250', prereqs: ['MAT130'] },
      { code: 'PHY108+L', prereqs: ['PHY107'] },
      { code: 'PHI104' }
    ]
  },
  {
    semester: '5th',
    credits: 13,
    courses: [
      { code: 'CSE231+L', prereqs: ['CSE173'] },
      { code: 'MAT350', prereqs: ['MAT250'] },
      { code: 'EEE141+L', prereqs: ['PHY107', 'MAT120'] },
      { code: 'ENG115', prereqs: ['ENG103'] }
    ]
  },
  {
    semester: '6th',
    credits: 7,
    courses: [
      { code: 'CSE299', prereqs: ['60 Credits'], note: '†' },
      { code: 'MAT361', prereqs: ['MAT250'] },
      { code: 'HIS101' }
    ]
  },
  {
    semester: '7th',
    credits: 14,
    courses: [
      { code: 'CSE332', prereqs: ['CSE231'] },
      { code: 'CHE101+L' },
      { code: 'EEE111+L', prereqs: ['EEE141'] },
      { code: 'HIS102' }
    ]
  },
  {
    semester: '8th',
    credits: 12,
    courses: [
      { code: 'CSE323', prereqs: ['CSE332'] },
      { code: 'CSE373', prereqs: ['CSE225', 'MAT361'] },
      { code: 'CSE311+L', prereqs: ['CSE225'] },
      { code: 'POL101/104' }
    ]
  },
  {
    semester: '9th',
    credits: 13,
    courses: [
      { code: 'CSE331+L', prereqs: ['CSE323'] },
      { code: 'BIO103+L' },
      { code: 'CSE327+L', prereqs: ['CSE311'] },
      { code: 'ECO101/104' }
    ]
  },
  {
    semester: '10th',
    credits: 9,
    courses: [
      { code: 'EEE452' },
      { code: 'CSE425', prereqs: ['CSE327'] },
      { code: 'SOC101/ANT101/ENV203/GEO205' }
    ]
  },
  {
    semester: '11th',
    credits: 7.5,
    courses: [
      { code: 'CSE499A', prereqs: ['100 Credits + Core'], note: '**' },
      { code: 'ELECT1' },
      { code: 'ELECT2' }
    ]
  },
  {
    semester: '12th',
    credits: 7.5,
    courses: [
      { code: 'CSE499B', prereqs: ['CSE499A'] },
      { code: 'ELECT3' },
      { code: 'OPEN ELECT' }
    ]
  }
];

export default function PrerequisiteRoadmapPage() {
  const { student } = useSmartAdvisor();
  const { session } = useAuth();
  const [courses, setCourses] = useState<Array<{ code?: string; courseCode?: string; id?: string; prerequisites?: string[] }>>([]);
  const [fetchedCompleted, setFetchedCompleted] = useState<string[]>([]);
  const [programs, setPrograms] = useState<NsuProgram[]>([]);

  useEffect(() => {
    if (!session?.token) return;
    fetch(`${API_BASE}/api/student/completed-courses`, {
      headers: { Authorization: `Bearer ${session.token}` }
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const list = Array.isArray(data)
          ? data
          : data?.record?.completedCourses ?? data?.completedCourses ?? data?.courses ?? data?.items ?? [];
        if (list.length > 0) {
          setFetchedCompleted(
            list
              .map((c: string | { courseCode?: string; code?: string; id?: string }) =>
                typeof c === 'string'
                  ? c.toUpperCase()
                  : (c.courseCode ?? c.code ?? c.id ?? '').toUpperCase()
              )
              .filter(Boolean)
          );
        }
      })
      .catch(() => undefined);
  }, [session?.token]);

  useEffect(() => {
    fetch(`${API_BASE}/api/nsu-programs`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        const list = Array.isArray(data) ? data : data?.programs ?? [];
        if (list.length > 0) setPrograms(list);
      })
      .catch(() => undefined);

    fetch(`${API_BASE}/api/courses`)
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (Array.isArray(data)) setCourses(data);
        else if (Array.isArray(data?.courses)) setCourses(data.courses);
      })
      .catch(() => undefined);
  }, []);

  const completedSet = useMemo(() => {
    const norm = (s: string) => s.replace(/\s+/g, '').toUpperCase();
    const fromStudent = (student?.completedCourses ?? []).map((c: { code?: string; courseCode?: string }) =>
      norm(c.code ?? c.courseCode ?? '')
    );
    return new Set([...fromStudent, ...fetchedCompleted.map(norm)].filter(Boolean));
  }, [student?.completedCourses, fetchedCompleted]);

  const selectedProgram = useMemo(() => {
    const id = session?.studentId ?? '';
    const suffix = id.slice(-2);
    const matched = programs.find((p) => (p as { idSuffixes?: string[] }).idSuffixes?.includes(suffix));
    return matched?.code ?? 'BSCSE';
  }, [session?.studentId, programs]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.code === selectedProgram),
    [programs, selectedProgram]
  );

  const sequenceRows: SequenceRow[] = useMemo(() => {
    if (selectedProgram === 'BSCSE' || selectedProgram === 'CSE') {
      return BSCSE_SEQUENCE;
    }

    const prefixes = activeProgram?.corePrefixes ?? [selectedProgram.replace(/^BS|^BA/, '')];
    const matching = (courses ?? []).filter((course) => {
      const c = course as { code?: string; courseCode?: string; id?: string };
      const code = (c.code ?? c.courseCode ?? c.id ?? '').toUpperCase();
      return prefixes.some((pref) => code.startsWith(pref.toUpperCase()));
    });

    const source = matching.length > 0 ? matching.slice(0, 36) : (courses ?? []).slice(0, 36);
    const rows: SequenceRow[] = [];
    const ordinals = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th', '11th', '12th'];

    for (let i = 0; i < source.length; i += 3) {
      const chunk = source.slice(i, i + 3);
      const semIdx = Math.floor(i / 3);
      rows.push({
        semester: ordinals[semIdx] ?? `${semIdx + 1}th`,
        credits: chunk.length * 3,
        courses: chunk.map((course) => {
          const c = course as { code?: string; courseCode?: string; id?: string; prerequisites?: string[] };
          return {
            code: (c.code ?? c.courseCode ?? c.id ?? '').toUpperCase(),
            prereqs: c.prerequisites ?? []
          };
        })
      });
    }
    return rows;
  }, [selectedProgram, activeProgram, courses]);

  const totalCredits = useMemo(
    () => activeProgram?.requiredCredits ?? sequenceRows.reduce((sum, r) => sum + r.credits, 0),
    [activeProgram, sequenceRows]
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <GitBranch className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              Recommended Sequence of Courses ({selectedProgram})
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Department-wise prerequisite roadmap &amp; semester sequence.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" /> Completed
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-1 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            <Sparkles className="h-3.5 w-3.5" /> Available
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-1 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <Lock className="h-3.5 w-3.5" /> Locked
          </span>
        </div>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-300 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b-2 border-slate-400 bg-slate-100 text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
              <th className="w-24 border-r border-slate-300 px-4 py-3 text-center font-semibold italic dark:border-slate-700">
                Semester
              </th>
              <th className="px-4 py-3 text-center font-semibold italic">Course</th>
              <th className="w-24 border-l border-slate-300 px-4 py-3 text-center font-semibold italic dark:border-slate-700">
                Credits
              </th>
            </tr>
          </thead>
          <tbody>
            {sequenceRows.map((row, idx) => (
              <tr
                key={row.semester}
                className={
                  idx % 2 === 0
                    ? 'bg-slate-100/80 dark:bg-slate-800/40'
                    : 'bg-white dark:bg-slate-900'
                }
              >
                <td className="border-r border-slate-300 px-4 py-3 text-center font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-200">
                  {row.semester}
                </td>
                <td className="px-4 py-3">
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
                    {row.courses.map((item) => {
                      const normCode = item.code.replace(/\s+/g, '').toUpperCase();
                      const baseCode = normCode.replace('+L', '').split('/')[0];
                      const isCompleted = completedSet.has(baseCode) || completedSet.has(normCode);
                      const prereqs = item.prereqs ?? [];
                      const missing = prereqs.filter(
                        (p) => !p.includes('Credits') && !completedSet.has(p.replace(/\s+/g, '').toUpperCase())
                      );
                      const isAvailable = !isCompleted && missing.length === 0;

                      const boxStyle: React.CSSProperties = isCompleted
                        ? { backgroundColor: '#dcfce7', borderColor: '#16a34a', color: '#14532d' }
                        : isAvailable
                        ? { backgroundColor: '#dbeafe', borderColor: '#2563eb', color: '#1e3a8a' }
                        : { backgroundColor: '#e2e8f0', borderColor: '#94a3b8', color: '#334155' };

                      return (
                        <div
                          key={item.code}
                          style={boxStyle}
                          className="flex flex-col items-center justify-center rounded border-2 px-2.5 py-1.5 text-center"
                        >
                          <div className="flex items-center gap-1 font-bold">
                            <span>{item.code}</span>
                            {item.note && <span className="text-xs">{item.note}</span>}
                            {isCompleted ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            ) : !isAvailable ? (
                              <Lock className="h-3 w-3 text-slate-400" />
                            ) : null}
                          </div>
                          {prereqs.length > 0 && (
                            <span className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                              ↳ {prereqs.join(', ')}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </td>
                <td className="border-l border-slate-300 px-4 py-3 text-center font-semibold text-slate-800 dark:border-slate-700 dark:text-slate-200">
                  {row.credits}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-400 bg-slate-50 dark:border-slate-600 dark:bg-slate-800/80">
              <td colSpan={2} className="px-4 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                † after completion of 60 credits &nbsp;|&nbsp; ** after completion of 100 credits and all core courses
              </td>
              <td className="border-l border-slate-300 px-4 py-2.5 text-center font-bold text-slate-900 dark:border-slate-700 dark:text-white">
                Total: {totalCredits}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
