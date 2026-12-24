'use client';

import React, { useEffect, useState } from 'react';
import { Calculator, Plus, Trash2 } from 'lucide-react';
import { useSmartAdvisor } from '../../../src/store/smartAdvisorStore';
import { resolveNsuCredits } from '../../../src/lib/api';

interface CourseRow {
  grade: string;
  credit: string;
  retake: boolean;
  dropped: boolean;
}

const GRADE_POINTS: Record<string, number> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  D: 1.0,
  F: 0.0
};

export default function CgpaCalculatorPage() {
  const { student } = useSmartAdvisor();
  const [courses, setCourses] = useState<CourseRow[]>([
    { grade: '', credit: '', retake: false, dropped: false }
  ]);
  const [prevCgpa, setPrevCgpa] = useState<string>('');
  const [prevCredits, setPrevCredits] = useState<string>('');
  const [mode, setMode] = useState<'saved' | 'manual'>('manual');
  const [showResult, setShowResult] = useState<boolean>(false);

  useEffect(() => {
    if (mode !== 'saved' || !student) return;
    const s = student as {
      cgpa?: number;
      earnedCredits?: number;
      creditsEarned?: number;
      totalCredits?: number;
      completedCourses?: { code?: string; grade?: string; credits?: number }[];
    };
    const hasCompleted = Array.isArray(s.completedCourses) && s.completedCourses.length > 0;
    if (typeof s.cgpa === 'number') {
      setPrevCgpa(s.cgpa.toFixed(2));
    }
    const creditsVal = hasCompleted
      ? s.completedCourses!.reduce((sum, c) => {
          const g = (c.grade ?? '').toUpperCase();
          if (g === 'F' || g === 'W' || g === 'I' || g === 'R') return sum;
          return sum + resolveNsuCredits(c.code ?? '', c.credits);
        }, 0)
      : (s.earnedCredits ?? s.creditsEarned ?? s.totalCredits);
    if (typeof creditsVal === 'number' && creditsVal > 0) {
      setPrevCredits(String(creditsVal));
    }
  }, [student, mode]);

  const switchMode = (nextMode: 'saved' | 'manual') => {
    setMode(nextMode);
    if (nextMode === 'manual') {
      setPrevCgpa('');
      setPrevCredits('');
    }
  };

  const addCourse = () => {
    setCourses((prev) => [...prev, { grade: '', credit: '', retake: false, dropped: false }]);
  };

  const removeCourse = (index: number) => {
    setCourses((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== index) : prev));
  };

  const updateCourse = <K extends keyof CourseRow>(index: number, field: K, value: CourseRow[K]) => {
    setCourses((prev) =>
      prev.map((course, i) => (i === index ? { ...course, [field]: value } : course))
    );
  };

  const calculateCurrentSemesterGPA = () => {
    let totalPoints = 0;
    let totalCredits = 0;
    courses.forEach(({ grade, credit, dropped }) => {
      const cr = parseFloat(credit);
      if (!dropped && GRADE_POINTS[grade] !== undefined && !Number.isNaN(cr) && cr > 0) {
        totalPoints += GRADE_POINTS[grade] * cr;
        totalCredits += cr;
      }
    });
    return { gpa: totalCredits > 0 ? totalPoints / totalCredits : 0, credits: totalCredits };
  };

  const calculateCGPA = () => {
    const baseCgpa = parseFloat(prevCgpa) || 0;
    const baseCredits = parseFloat(prevCredits) || 0;
    let totalPoints = baseCgpa * baseCredits;
    let totalCredits = baseCredits;

    courses.forEach(({ grade, credit, retake, dropped }) => {
      const cr = parseFloat(credit);
      if (!grade || GRADE_POINTS[grade] === undefined || Number.isNaN(cr) || cr <= 0) return;

      if (dropped) {
        totalCredits -= cr;
        totalPoints -= GRADE_POINTS[grade] * cr;
      } else if (retake) {
        totalPoints += GRADE_POINTS[grade] * cr;
      } else {
        totalPoints += GRADE_POINTS[grade] * cr;
        totalCredits += cr;
      }
    });

    return { cgpa: totalCredits > 0 ? totalPoints / totalCredits : 0, credits: totalCredits };
  };

  const { gpa, credits } = calculateCurrentSemesterGPA();
  const { cgpa, credits: totalCredits } = calculateCGPA();

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-white">
              CGPA &amp; Credit Calculator
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Simulate your current semester GPA, retakes, dropped courses, and updated CGPA.
            </p>
          </div>
        </div>

        <div className="mb-5 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => switchMode('saved')}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              mode === 'saved'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            Saved CGPA &amp; Credits
          </button>
          <button
            type="button"
            onClick={() => switchMode('manual')}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              mode === 'manual'
                ? 'bg-blue-600 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
            }`}
          >
            Manual CGPA &amp; Credits
          </button>
        </div>

        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Previous CGPA
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              max="4"
              placeholder="0.00"
              value={prevCgpa}
              onChange={(e) => {
                setMode('manual');
                setPrevCgpa(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">
              Previous Credits Completed
            </label>
            <input
              type="number"
              min="0"
              placeholder="0"
              value={prevCredits}
              onChange={(e) => {
                setMode('manual');
                setPrevCredits(e.target.value);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>
        </div>

        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">
          Current Semester Courses
        </h2>
        <div className="space-y-2.5">
          {courses.map((course, index) => (
            <div
              key={index}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/50"
            >
              <select
                value={course.grade}
                onChange={(e) => updateCourse(index, 'grade', e.target.value)}
                className="min-w-[120px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Select Grade</option>
                {Object.keys(GRADE_POINTS).map((g) => (
                  <option key={g} value={g}>
                    {g} ({GRADE_POINTS[g].toFixed(1)})
                  </option>
                ))}
              </select>
              <input
                type="number"
                placeholder="Credit"
                min="0"
                step="0.5"
                value={course.credit}
                onChange={(e) => updateCourse(index, 'credit', e.target.value)}
                className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <label className="flex items-center gap-1.5 px-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={course.retake}
                  onChange={(e) => updateCourse(index, 'retake', e.target.checked)}
                  className="rounded border-slate-300"
                />
                Retake
              </label>
              <label className="flex items-center gap-1.5 px-2 text-sm text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={course.dropped}
                  onChange={(e) => updateCourse(index, 'dropped', e.target.checked)}
                  className="rounded border-slate-300"
                />
                Dropped
              </label>
              {courses.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeCourse(index)}
                  aria-label="Remove course"
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={addCourse}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" /> Add Course
          </button>
          <button
            type="button"
            onClick={() => setShowResult(true)}
            className="rounded-lg bg-blue-600 px-6 py-2 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Show Result
          </button>
        </div>

        {showResult && (
          <div className="mt-6 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Metric</th>
                  <th className="px-4 py-3 font-semibold">Result</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                <tr>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">
                    Current Semester GPA
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                    {gpa.toFixed(2)} ({credits} credits)
                  </td>
                </tr>
                <tr>
                  <td className="px-4 py-3 text-slate-700 dark:text-slate-300">Updated CGPA</td>
                  <td className="px-4 py-3 font-semibold text-blue-600 dark:text-blue-400">
                    {cgpa.toFixed(2)} ({totalCredits} total credits)
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
