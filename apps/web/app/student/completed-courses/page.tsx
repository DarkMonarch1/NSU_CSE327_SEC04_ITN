'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import {
  api,
  resolveNsuCredits,
  type NsuProgramRegistry,
} from '@/lib/api';
import {
  COURSE_CATEGORY_DEFINITIONS,
  matchesCourseCategory,
  type CourseCategoryId,
  type CourseCategoryProgram,
} from '@/lib/course-categories';
import { completedCourseColor, courseColorClass } from '@/lib/course-state';
import {
  Search,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  BookOpen,
  GraduationCap,
  Upload,
  FileText,
} from 'lucide-react';

const GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'I', 'W', 'Waiver'] as const;

const PASSING_GRADES = new Set(['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'WAIVER']);

const GRADE_POINTS: Record<string, number> = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  F: 0.0,
};

const PAGE_LIMIT = 25;

interface UniqueCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
}

function sortByCourseCode(a: UniqueCourse, b: UniqueCourse): number {
  return a.code.localeCompare(b.code, undefined, { numeric: true });
}

export default function CompletedCoursesPage() {
  const { session, isReady, updateProfile } = useAuth();
  const {
    student,
    sections: fallbackSections,
    refreshAcademicRecord,
    catalogRevision,
  } = useSmartAdvisor();

  // Completed courses state
  const [completedCourses, setCompletedCourses] = useState<
    Array<{ code: string; grade: string; credits: number; title?: string; isWaiver?: boolean; isCustom?: boolean }>
  >([]);
  const [customCode, setCustomCode] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCredits, setCustomCredits] = useState('3');
  const [customGrade, setCustomGrade] = useState<string>('A');
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [targetSemestersLeft, setTargetSemestersLeft] = useState(
    session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4
  );
  const [savingTarget, setSavingTarget] = useState(false);
  const [targetNotice, setTargetNotice] = useState<string | null>(null);

  // Unique catalog courses + NSU program registry
  const [courses, setCourses] = useState<UniqueCourse[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [programRegistry, setProgramRegistry] = useState<NsuProgramRegistry | null>(null);

  useEffect(() => {
    const savedTarget =
      session?.targetSemestersLeft ?? session?.defaultSemestersLeft;
    if (savedTarget !== undefined) setTargetSemestersLeft(savedTarget);
  }, [session?.targetSemestersLeft, session?.defaultSemestersLeft]);

  // Unique course logger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CourseCategoryId>('all');
  const [page, setPage] = useState(1);
  const [courseGrades, setCourseGrades] = useState<Record<string, string>>({});
  const [showAllElectives, setShowAllElectives] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Load transcript on mount
  useEffect(() => {
    if (!isReady || !session?.token) return;
    const loadTranscript = async () => {
      try {
        const res = await api.getStudentTranscript(session.token);
        setCompletedCourses(res.record.completedCourses || []);
      } catch (err) {
        console.error('Failed to load transcript:', err);
      } finally {
        setIsLoadingTranscript(false);
      }
    };
    loadTranscript();
  }, [isReady, session?.token]);

  // Load NSU program registry to tailor category tabs to the student's degree.
  useEffect(() => {
    let cancelled = false;
    api
      .listNsuPrograms()
      .then((registry) => {
        if (!cancelled) setProgramRegistry(registry);
      })
      .catch(() => {
        // Fallback program info below still keeps the logger usable.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Fetch unique courses from GET /api/courses (901 unique courses, no sections).
  useEffect(() => {
    let cancelled = false;

    const loadUniqueCourses = async () => {
      setLoadingCatalog(true);
      const seen = new Map<string, UniqueCourse>();

      try {
        const res = await api.listCourses('271');
        for (const entry of res.courses ?? []) {
          const course = entry.course;
          const code = course.code.trim();
          const key = code.toUpperCase();
          if (!key || seen.has(key)) continue;
          seen.set(key, {
            code,
            title: course.title?.trim() || code,
            credits: resolveNsuCredits(code, course.credits),
            department: course.department ?? '',
            prerequisiteCodes: (course.prerequisiteCodes ?? []).map((p) => p.trim().toUpperCase()),
            minCreditsRequired: course.minCreditsRequired,
          });
        }
      } catch {
        // Offline/in-memory fallback: collapse sections into unique courses.
        for (const section of fallbackSections) {
          const code = section.courseCode.trim();
          const key = code.toUpperCase();
          if (!key || seen.has(key)) continue;
          seen.set(key, {
            code,
            title: section.courseTitle?.trim() || code,
            credits: resolveNsuCredits(code, section.credits),
            department: section.department ?? '',
            prerequisiteCodes: (section.prerequisites ?? []).map((p) => p.trim().toUpperCase()),
            minCreditsRequired: section.minCreditsRequired,
          });
        }
      } finally {
        if (!cancelled) {
          setCourses(Array.from(seen.values()).sort(sortByCourseCode));
          setLoadingCatalog(false);
        }
      }
    };

    void loadUniqueCourses();
    return () => {
      cancelled = true;
    };
  }, [catalogRevision, fallbackSections]);

  const program = useMemo<CourseCategoryProgram>(() => {
    const code = (student.programCode || '').trim().toUpperCase();
    const matched = programRegistry?.programs.find(
      (entry) => entry.code.toUpperCase() === code
    );
    if (matched) return matched;

    // Initial/offline fallback until the live registry responds.
    const department = student.department || (code === 'CSE' ? 'CSE' : 'All');
    return {
      code: code || 'NSU',
      name: student.program,
      department,
      requiredCredits: student.creditsTotal,
      corePrefixes: code === 'CSE' ? ['CSE', 'MAT', 'PHY'] : [],
      curriculumPrefixes: code === 'CSE' ? ['CSE'] : [],
      curriculumCodes: [],
    };
  }, [
    programRegistry,
    student.programCode,
    student.department,
    student.program,
    student.creditsTotal,
  ]);

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<CourseCategoryId, number>;
    for (const definition of COURSE_CATEGORY_DEFINITIONS) {
      counts[definition.id] = courses.reduce(
        (total, course) =>
          total +
          (matchesCourseCategory(definition.id, course.code, program) ? 1 : 0),
        0
      );
    }
    return counts;
  }, [courses, program]);

  const earnedCredits = useMemo(
    () =>
      completedCourses.reduce((sum, course) => {
        const grade = String(course.grade ?? '').toUpperCase();
        return ['F', 'I', 'W'].includes(grade) ? sum : sum + Number(course.credits ?? 3);
      }, 0),
    [completedCourses]
  );

  const computedCgpa = useMemo(() => {
    let qualityPoints = 0;
    let gradedCredits = 0;
    for (const course of completedCourses) {
      const grade = String(course.grade ?? '').toUpperCase();
      const points = GRADE_POINTS[grade];
      if (points === undefined) continue;
      const credits = Number(course.credits ?? 3);
      qualityPoints += points * credits;
      gradedCredits += credits;
    }
    return gradedCredits > 0 ? Number((qualityPoints / gradedCredits).toFixed(2)) : 0;
  }, [completedCourses]);

  const passedCourseCodes = useMemo(
    () =>
      new Set(
        completedCourses
          .filter((course) => PASSING_GRADES.has(String(course.grade ?? '').toUpperCase()))
          .map((course) => course.code.trim().toUpperCase())
      ),
    [completedCourses]
  );

  const filteredCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const compactQuery = query.replace(/[-\s]+/g, '');

    return courses.filter((course) => {
      if (!matchesCourseCategory(selectedCategory, course.code, program)) return false;
      if (selectedCategory === 'department-trail' && !showAllElectives) {
        const meetsPrereqs = course.prerequisiteCodes.every((prereq) =>
          passedCourseCodes.has(prereq)
        );
        const meetsCreditFloor =
          course.minCreditsRequired === undefined ||
          earnedCredits >= Number(course.minCreditsRequired);
        if (!meetsPrereqs || !meetsCreditFloor) return false;
      }
      if (!query) return true;

      const code = course.code.toLowerCase();
      const title = course.title.toLowerCase();
      const compactCode = code.replace(/[-\s]+/g, '');
      return (
        code.includes(query) ||
        title.includes(query) ||
        compactCode.includes(compactQuery)
      );
    });
  }, [
    courses,
    selectedCategory,
    searchQuery,
    program,
    showAllElectives,
    passedCourseCodes,
    earnedCredits,
  ]);

  const totalCount = filteredCourses.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_LIMIT));
  const currentPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () =>
      filteredCourses.slice(
        (currentPage - 1) * PAGE_LIMIT,
        currentPage * PAGE_LIMIT
      ),
    [filteredCourses, currentPage]
  );

  const activeCategory =
    COURSE_CATEGORY_DEFINITIONS.find((definition) => definition.id === selectedCategory) ??
    COURSE_CATEGORY_DEFINITIONS[0];

  // Add course to completed list (unique course code, selected grade, resolved NSU credits)
  const handleAddCourse = (course: UniqueCourse) => {
    const existing = completedCourses.find((c) => c.code === course.code);
    if (existing) return;

    setCompletedCourses((prev) => [
      ...prev,
      {
        code: course.code,
        grade: courseGrades[course.code] ?? 'A',
        credits: resolveNsuCredits(course.code, course.credits),
      },
    ]);
  };

  // Remove course from completed list
  const handleRemoveCourse = (code: string) => {
    setCompletedCourses((prev) => prev.filter((c) => c.code !== code));
  };

  // Update grade for a completed course
  const handleGradeChange = (code: string, grade: string) => {
    setCompletedCourses((prev) =>
      prev.map((c) => (c.code === code ? { ...c, grade, isWaiver: grade === 'Waiver' } : c))
    );
  };

  const handleAddCustomCourse = () => {
    const code = customCode.trim().toUpperCase().replace(/[-\s]+/g, ' ');
    const credits = Number(customCredits);
    if (!code || !customTitle.trim() || !Number.isFinite(credits) || credits <= 0) return;
    if (completedCourses.some((course) => course.code.toUpperCase() === code)) return;
    setCompletedCourses((previous) => [
      ...previous,
      {
        code,
        title: customTitle.trim(),
        credits,
        grade: customGrade,
        isWaiver: customGrade === 'Waiver',
        isCustom: true,
      },
    ]);
    setCustomCode('');
    setCustomTitle('');
    setCustomCredits('3');
  };

  // Save transcript to backend (PUT /api/student/completed-courses persists in Supabase)
  const handleSave = async () => {
    if (!session?.token) return;
    setIsSaving(true);
    setSaveStatus('saving');
    try {
      const saved = await api.saveStudentTranscript(session.token, completedCourses);
      if (saved?.record?.completedCourses) {
        setCompletedCourses(saved.record.completedCourses);
      }
      // Immediately re-fetch the authoritative transcript so the sidebar
      // standing, CGPA and earned credits update without a page reload.
      await refreshAcademicRecord();
      setSaveStatus('success');
      setTimeout(() => setSaveStatus('idle'), 2000);
    } catch (err) {
      console.error('Failed to save transcript:', err);
      setSaveStatus('error');
      setTimeout(() => setSaveStatus('idle'), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveGraduationTarget = async () => {
    if (!session?.studentId) return;
    setSavingTarget(true);
    setTargetNotice(null);
    try {
      await updateProfile(session.studentId, session.name ?? student.name, targetSemestersLeft);
      setTargetNotice('Graduation target saved.');
    } catch (error) {
      setTargetNotice(error instanceof Error ? error.message : 'Could not save your target.');
    } finally {
      setSavingTarget(false);
    }
  };

  // Import an NSU RDS3 grade-history PDF, merge pairs, save and refresh stats.
  const handleRds3Upload = async (file: File | null | undefined) => {
    if (!file || !session?.token) return;
    setIsImporting(true);
    setImportError(null);
    setImportStatus(null);
    try {
      const res = await api.importRds3Pdf(session.token, file);
      if (res?.record?.completedCourses) {
        setCompletedCourses(res.record.completedCourses);
      }
      await refreshAcademicRecord();
      setImportStatus(
        `Imported ${res.importedCount} course${res.importedCount === 1 ? '' : 's'} (${res.addedCourses.length} new) — ${res.record.creditsCompleted.toFixed(1)} Cr, CGPA ${res.record.cgpa.toFixed(2)}`
      );
      setSaveStatus('success');
      setTimeout(() => setSaveStatus('idle'), 2500);
    } catch (err) {
      console.error('Failed to import RDS3 PDF:', err);
      setImportError(err instanceof Error ? err.message : 'Failed to import the RDS3 PDF.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const totalCompletedCredits = earnedCredits;
  const totalCredits = student.creditsTotal;
  const remainingCredits = Math.max(0, totalCredits - earnedCredits);
  const maxCredits = session?.maxCredits ?? student.maxCredits ?? 14;
  const targetSemesters = Math.max(1, targetSemestersLeft);
  const cappedCreditsPerSemester = remainingCredits > 0
    ? Math.min(maxCredits, Math.max(9, Math.ceil(remainingCredits / targetSemesters)))
    : 0;
  const capDescription = session?.customMaxCredits !== null && session?.customMaxCredits !== undefined
    ? `${maxCredits}-credit Admin-set cap`
    : earnedCredits >= 100
    ? `${maxCredits}-credit senior cap (100+ credits)`
    : computedCgpa >= 3.5 && earnedCredits < 100
    ? `${maxCredits}-credit merit cap (CGPA ≥ 3.50)`
    : `${maxCredits}-credit semester cap`;
  const progressPercent =
    totalCredits > 0 ? Math.min(100, (earnedCredits / totalCredits) * 100) : 0;
  const firstRow = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, currentPage * PAGE_LIMIT);

  return (
    <AuthGuard allowedRole="student">
      <div className="flex w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
        <StudentSidebar />

        <main className="flex-1 min-w-0 w-full p-3 pb-20 sm:p-6 sm:pb-20 lg:p-8 lg:pb-20 overflow-y-auto">
          <div className="max-w-7xl mx-auto space-y-6">
            {/* Header */}
            <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl p-5 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                  Completed Courses
                </h2>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Log unique NSU courses with grades — no sections, faculty, rooms, or schedules
                </p>
              </div>
              <div className="flex items-center flex-wrap gap-3">
                <div className="text-sm text-slate-500 dark:text-slate-400">
                  Earned:{' '}
                  <span className="font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {earnedCredits.toFixed(1)} / {totalCredits} Cr
                  </span>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  className="hidden"
                  onChange={(e) => void handleRds3Upload(e.target.files?.[0])}
                />
                <button
                  type="button"
                  disabled={isImporting || isLoadingTranscript}
                  onClick={() => fileInputRef.current?.click()}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                    isImporting
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-indigo-600 hover:bg-indigo-700 text-white'
                  }`}
                >
                  {isImporting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Importing PDF...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Upload NSU RDS3 Grade History PDF</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={isSaving || isLoadingTranscript}
                  onClick={handleSave}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
                    isSaving
                      ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Save Transcript</span>
                    </>
                  )}
                </button>
                {saveStatus === 'success' && (
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                  </span>
                )}
                {saveStatus === 'error' && (
                  <span className="text-xs font-semibold text-rose-600 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> Save failed
                  </span>
                )}
              </div>
            </div>

            <section className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
              <h3 className="text-sm font-bold text-indigo-900 dark:text-indigo-100">Pacing Summary</h3>
              <div className="mt-2 grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                <div>
                  <div className="text-indigo-700 dark:text-indigo-300">CGPA</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{computedCgpa.toFixed(2)}</div>
                </div>
                <div>
                  <div className="text-indigo-700 dark:text-indigo-300">Earned credits</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{earnedCredits.toFixed(1)} Cr</div>
                </div>
                <div>
                  <div className="text-indigo-700 dark:text-indigo-300">Remaining credits</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{remainingCredits.toFixed(1)} Cr</div>
                </div>
                <div>
                  <div className="text-indigo-700 dark:text-indigo-300">Capped semester pace</div>
                  <div className="font-bold tabular-nums text-slate-900 dark:text-slate-100">{cappedCreditsPerSemester} Cr/sem</div>
                </div>
              </div>
              <p className="mt-2 text-xs text-indigo-700 dark:text-indigo-300">
                {capDescription} • about {Math.ceil(remainingCredits / maxCredits)} semesters at the active cap.
              </p>
            </section>

            {session?.batchCode && session.academicSystem && (
              <section className="rounded-2xl border border-indigo-100 bg-indigo-50/70 p-4 dark:border-indigo-900 dark:bg-indigo-950/30">
                <div className="text-sm font-bold text-indigo-900 dark:text-indigo-100">
                  Batch {session.batchCode} ({session.batchTerm} {Number(session.batchCode.slice(0, 2)) + 2000}) •{' '}
                  {session.academicSystemLabel ?? session.academicSystem} • {session.programYears ?? 4}-Year{' '}
                  {session.programCode === 'PHARM' || session.programCode === 'PHR' ? 'B.Pharm' : session.programCode === 'ARCH' ? 'B.Arch' : session.programCode}{' '}
                  ({session.standardTotalSemesters} Semesters)
                </div>
                <div className="mt-1 text-xs text-indigo-700 dark:text-indigo-300">
                  Default {session.defaultSemestersLeft} semesters left • {Math.ceil(
                    Math.max(0, totalCredits - earnedCredits) / Math.max(1, targetSemestersLeft)
                  )} Cr/sem at your selected pace
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <label htmlFor="completed-graduation-target" className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    Target semesters to graduate
                  </label>
                  <select
                    id="completed-graduation-target"
                    value={targetSemestersLeft}
                    onChange={(event) => setTargetSemestersLeft(Number(event.target.value))}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-900"
                  >
                    {Array.from({ length: 15 }, (_, index) => index + 1).map((count) => (
                      <option key={count} value={count}>{count}</option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={savingTarget}
                    onClick={() => void handleSaveGraduationTarget()}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                  >
                    {savingTarget ? 'Saving…' : 'Save target'}
                  </button>
                  {targetNotice && <span className="text-xs text-slate-500">{targetNotice}</span>}
                </div>
              </section>
            )}

            {(importStatus || importError) && (
              <div
                className={`rounded-2xl px-4 py-3 text-xs font-semibold border flex items-center gap-2 ${
                  importError
                    ? 'bg-rose-50 dark:bg-rose-500/10 border-rose-200 dark:border-rose-500/30 text-rose-700 dark:text-rose-300'
                    : 'bg-emerald-50 dark:bg-emerald-500/10 border-emerald-200 dark:border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {importError ? (
                  <AlertCircle className="w-4 h-4 shrink-0" />
                ) : (
                  <FileText className="w-4 h-4 shrink-0" />
                )}
                <span className="flex-1">{importError ?? importStatus}</span>
                <button
                  type="button"
                  onClick={() => {
                    setImportError(null);
                    setImportStatus(null);
                  }}
                  className="text-[11px] underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Degree Progress Bar — Earned / Required + CGPA (top of page) */}
            <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl p-5 border border-slate-200/90 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <GraduationCap className="w-5 h-5 text-indigo-600 dark:text-indigo-300" />
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                      Degree Progress
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Spring 2027 (Term 271) &bull; {program.code} Track
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-5">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Earned / Required
                    </div>
                    <div className="text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                      {earnedCredits.toFixed(1)} / {totalCredits} Cr
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      CGPA
                    </div>
                    <div className="text-sm font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                      {computedCgpa.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                      Progress
                    </div>
                    <div className="text-sm font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                      {progressPercent.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </div>
              <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2.5 overflow-hidden mt-3">
                <div
                  className="bg-gradient-to-r from-indigo-600 to-emerald-500 h-2.5 rounded-full transition-all"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left + Center: Unique NSU Course Logger */}
              <div className="lg:col-span-2 min-w-0 space-y-5">
                {/* NSU Curriculum Categories + Search */}
                <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl border border-slate-200/90 shadow-sm p-4 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 flex items-center justify-center shrink-0">
                        <BookOpen className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                          NSU Unique Course Logger
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {program.code} &bull; {student.program || program.name || 'Undergraduate Program'} &bull; {courses.length} unique courses
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-mono font-bold whitespace-nowrap self-start sm:self-auto">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      COURSE-ONLY CATALOG
                    </span>
                  </div>

                  {/* Program-tailored Category Filter Tabs */}
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {COURSE_CATEGORY_DEFINITIONS.map((definition) => {
                      const isActive = selectedCategory === definition.id;
                      return (
                        <button
                          key={definition.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategory(definition.id);
                            setPage(1);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                            isActive
                              ? 'bg-nsu-navy text-white shadow-sm dark:bg-teal-600 dark:text-white'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span>{definition.id === 'department-trail' ? `${program.code} Trail Courses` : definition.label}</span>
                          <span
                            className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono tabular-nums ${
                              isActive
                                ? 'bg-white/20 text-white'
                                : 'bg-slate-200/70 dark:bg-slate-700 text-slate-500 dark:text-slate-300'
                            }`}
                          >
                            {categoryCounts[definition.id]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {selectedCategory === 'department-trail' && !showAllElectives
                        ? `${activeCategory.description} — showing only courses whose prerequisites you have completed`
                        : activeCategory.description}
                    </p>
                    {selectedCategory === 'department-trail' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAllElectives((prev) => !prev);
                          setPage(1);
                        }}
                        className={`self-start sm:self-auto shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                          showAllElectives
                            ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-200 dark:border-amber-500/30 text-amber-700 dark:text-amber-300'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {showAllElectives ? 'Prerequisite-Eligible Only' : 'Show All'}
                      </button>
                    )}
                  </div>

                  {/* Search Bar (course code or title only) */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setPage(1);
                      }}
                      placeholder="Search unique course code or title (e.g. CSE 327, Software Engineering)..."
                      className="w-full pl-10 pr-16 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-nsu-teal focus:bg-white dark:focus:bg-slate-950 shadow-sm transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setPage(1);
                        }}
                        className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-semibold cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <details className="rounded-xl border border-sky-200 dark:border-sky-900 bg-sky-50/60 dark:bg-sky-950/20 p-3">
                    <summary className="cursor-pointer text-xs font-bold text-sky-800 dark:text-sky-300">
                      + Add Custom / Waived Course
                    </summary>
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-5 gap-2">
                      <input aria-label="Custom course code" value={customCode} onChange={(event) => setCustomCode(event.target.value)} placeholder="Course code" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
                      <input aria-label="Custom course title" value={customTitle} onChange={(event) => setCustomTitle(event.target.value)} placeholder="Course title" className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:col-span-2" />
                      <input aria-label="Course credits" type="number" min="0.5" max="30" step="0.5" value={customCredits} onChange={(event) => setCustomCredits(event.target.value)} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs" />
                      <div className="flex gap-2">
                        <select aria-label="Course grade" value={customGrade} onChange={(event) => setCustomGrade(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-xs">
                          {GRADE_OPTIONS.map((grade) => <option key={grade} value={grade}>{grade}</option>)}
                        </select>
                        <button type="button" onClick={handleAddCustomCourse} className="rounded-lg bg-nsu-navy px-3 py-2 text-xs font-bold text-white">Add</button>
                      </div>
                    </div>
                </details>

                {/* Unique Course Catalog Table */}
                <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                        {selectedCategory === 'department-trail' ? `${program.code} Trail Courses` : activeCategory.label} &bull; Term 271
                      </h2>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      Showing {firstRow}-{endRow} of {totalCount} unique courses
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-700">
                          <th className="py-3 px-4">Course Code &amp; Title</th>
                          <th className="py-3 px-4 w-28">Credits</th>
                          <th className="py-3 px-4 text-right">Grade &amp; Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
                        {loadingCatalog ? (
                          <tr>
                            <td colSpan={3} className="py-10 text-center text-slate-400 text-xs">
                              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                              Loading unique NSU courses...
                            </td>
                          </tr>
                        ) : pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-10 text-center text-slate-400 text-xs">
                              No unique courses match your current category or search query.
                            </td>
                          </tr>
                        ) : (
                          pageItems.map((course) => {
                            const loggedCourse = completedCourses.find(
                              (c) => c.code.trim().toUpperCase() === course.code.trim().toUpperCase()
                            );
                            const passedCodes = new Set(
                              completedCourses
                                .filter((entry) => {
                                  const grade = entry.grade.trim().toUpperCase();
                                  return GRADE_POINTS[grade] !== undefined && grade !== 'F';
                                })
                                .map((entry) => entry.code.trim().toUpperCase())
                            );
                            const missingPrerequisites = course.prerequisiteCodes.some(
                              (code) => !passedCodes.has(code.trim().toUpperCase())
                            );
                            const belowCreditFloor =
                              course.minCreditsRequired !== undefined &&
                              totalCompletedCredits < course.minCreditsRequired;
                            const courseState = loggedCourse
                              ? completedCourseColor(loggedCourse.grade)
                              : missingPrerequisites || belowCreditFloor
                              ? 'prerequisite-locked'
                              : 'new';
                            const alreadyLogged = Boolean(loggedCourse);
                            const selectedGrade = courseGrades[course.code] ?? 'A';
                            const hasDistinctTitle =
                              course.title.trim().toUpperCase() !== course.code.trim().toUpperCase();

                            return (
                              <tr
                                key={course.code}
                                className={`border transition-colors ${courseColorClass(courseState)}`}
                              >
                                <td className="py-3.5 px-4">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900 dark:text-slate-100 text-xs font-mono tabular-nums">
                                      {course.code}
                                    </span>
                                    {course.title && (
                                      <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{course.title}</span>
                                    )}
                                    {alreadyLogged && (
                                      <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
                                        In Transcript
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[360px] truncate">
                                    {hasDistinctTitle ? course.title : 'NSU course'}
                                  </div>
                                </td>

                                <td className="py-3.5 px-4">
                                  <span className="inline-flex items-center px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-100 dark:border-indigo-500/30 text-[11px] font-bold font-mono tabular-nums whitespace-nowrap">
                                    {course.credits.toFixed(1)} Cr
                                  </span>
                                </td>

                                <td className="py-3.5 px-4 text-right">
                                  {alreadyLogged ? (
                                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 text-xs font-semibold cursor-not-allowed">
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Logged</span>
                                    </span>
                                  ) : (
                                    <div className="flex items-center justify-end gap-2">
                                      <select
                                        value={selectedGrade}
                                        onChange={(e) =>
                                          setCourseGrades((prev) => ({
                                            ...prev,
                                            [course.code]: e.target.value,
                                          }))
                                        }
                                        aria-label={`Grade for ${course.code}`}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-nsu-teal cursor-pointer"
                                      >
                                        {GRADE_OPTIONS.map((g) => (
                                          <option key={g} value={g}>
                                            {g}
                                          </option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() => handleAddCourse(course)}
                                        className="px-3 py-1.5 rounded-lg bg-nsu-navy hover:bg-nsu-teal text-white text-xs font-semibold transition-colors shadow-sm flex items-center gap-1 cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>Add</span>
                                      </button>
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

                  {/* Pagination Footer */}
                  <div className="p-3.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 flex items-center justify-between gap-3">
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      Page {currentPage} of {totalPages}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentPage <= 1 || loadingCatalog}
                        onClick={() => setPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={currentPage >= totalPages || loadingCatalog}
                        onClick={() => setPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Completed Courses List */}
              <div className="lg:col-span-1 min-w-0 space-y-5">
                {/* Current Transcript */}
                <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl p-5 border border-slate-200/90 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                      Your Transcript
                    </h3>
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                      {completedCourses.length} courses &bull; {totalCompletedCredits.toFixed(1)} Cr
                    </span>
                  </div>

                  {isLoadingTranscript ? (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                      Loading transcript...
                    </div>
                  ) : completedCourses.length === 0 ? (
                    <div className="text-center py-8 text-slate-400 text-xs">
                      <AlertCircle className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                      No completed courses yet. Select a unique course, choose a grade, and click Add.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {completedCourses.map((course) => (
                        <div
                          key={course.code}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${courseColorClass(
                            completedCourseColor(course.grade)
                          )}`}
                        >
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-xs text-slate-900 dark:text-slate-100 font-mono tabular-nums truncate">
                                {course.code}
                              </span>
                              {course.title && <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{course.title}</span>}
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-700 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                                {Number(course.credits ?? 3).toFixed(1)} Cr
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Grade: {course.grade}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={course.grade}
                              onChange={(e) => handleGradeChange(course.code, e.target.value)}
                              aria-label={`Transcript grade for ${course.code}`}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-nsu-teal cursor-pointer"
                            >
                              {GRADE_OPTIONS.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveCourse(course.code)}
                              className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1 rounded-md hover:bg-white dark:hover:bg-slate-700 transition-colors cursor-pointer"
                              title="Remove course"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Credits Summary */}
                  <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">
                        Total Completed Credits
                      </span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {totalCompletedCredits.toFixed(1)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">CGPA</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-300 tabular-nums">
                        {computedCgpa.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </AuthGuard>
  );
}
