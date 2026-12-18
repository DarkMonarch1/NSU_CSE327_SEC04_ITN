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
} from 'lucide-react';

const GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'F', 'P'] as const;

const PAGE_LIMIT = 25;

interface UniqueCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
}

function sortByCourseCode(a: UniqueCourse, b: UniqueCourse): number {
  return a.code.localeCompare(b.code, undefined, { numeric: true });
}

export default function CompletedCoursesPage() {
  const { session, isReady } = useAuth();
  const {
    student,
    sections: fallbackSections,
    refreshAcademicRecord,
    catalogRevision,
  } = useSmartAdvisor();

  // Completed courses state
  const [completedCourses, setCompletedCourses] = useState<
    Array<{ code: string; grade: string; credits: number }>
  >([]);
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');

  // Unique catalog courses + NSU program registry
  const [courses, setCourses] = useState<UniqueCourse[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [programRegistry, setProgramRegistry] = useState<NsuProgramRegistry | null>(null);

  // Unique course logger filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CourseCategoryId>('all');
  const [page, setPage] = useState(1);
  const [courseGrades, setCourseGrades] = useState<Record<string, string>>({});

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
      code: code || 'GEN',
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

  const filteredCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const compactQuery = query.replace(/[-\s]+/g, '');

    return courses.filter((course) => {
      if (!matchesCourseCategory(selectedCategory, course.code, program)) return false;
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
  }, [courses, selectedCategory, searchQuery, program]);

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
      prev.map((c) => (c.code === code ? { ...c, grade } : c))
    );
  };

  // Save transcript to backend
  const handleSave = async () => {
    if (!session?.token) return;
    setIsSaving(true);
    setSaveStatus('saving');
    try {
      await api.saveStudentTranscript(session.token, completedCourses);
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

  const totalCompletedCredits = completedCourses.reduce(
    (sum, c) => sum + Number(c.credits ?? 3),
    0
  );
  const totalCredits = student.creditsTotal;
  const firstRow = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, currentPage * PAGE_LIMIT);

  return (
    <AuthGuard allowedRole="student">
      <div className="flex w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
        <StudentSidebar />

        <main className="flex-1 min-w-0 w-full p-3 sm:p-6 lg:p-8 overflow-y-auto">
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
                    {totalCompletedCredits.toFixed(1)} / {totalCredits} Cr
                  </span>
                </div>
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
                          <span>{definition.label}</span>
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
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {activeCategory.description}
                  </p>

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

                {/* Unique Course Catalog Table */}
                <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                      <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight">
                        {activeCategory.label} &bull; Term 271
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
                            const alreadyLogged = completedCourses.some(
                              (c) => c.code === course.code
                            );
                            const selectedGrade = courseGrades[course.code] ?? 'A';
                            const hasDistinctTitle =
                              course.title.trim().toUpperCase() !== course.code.trim().toUpperCase();

                            return (
                              <tr
                                key={course.code}
                                className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${
                                  alreadyLogged
                                    ? 'bg-emerald-50/40 dark:bg-emerald-500/5'
                                    : ''
                                }`}
                              >
                                <td className="py-3.5 px-4">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="font-bold text-slate-900 dark:text-slate-100 text-xs font-mono tabular-nums">
                                      {course.code}
                                    </span>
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
                          className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 flex items-center justify-between gap-2"
                        >
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-xs text-slate-900 dark:text-slate-100 font-mono tabular-nums truncate">
                                {course.code}
                              </span>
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
                      <span className="text-slate-500 dark:text-slate-400">Degree Progress</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {totalCredits > 0
                          ? ((totalCompletedCredits / totalCredits) * 100).toFixed(1)
                          : '0.0'}
                        %
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full"
                        style={{
                          width: `${
                            totalCredits > 0
                              ? Math.min(100, (totalCompletedCredits / totalCredits) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* Quick Stats */}
                <div className="bg-white dark:bg-slate-900 dark:border-slate-800 rounded-2xl p-5 border border-slate-200/90 shadow-sm">
                  <div className="flex items-center gap-2 mb-3">
                    <GraduationCap className="w-4 h-4 text-indigo-600 dark:text-indigo-300" />
                    <h3 className="text-sm font-semibold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
                      Degree Progress
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Completed Credits
                      </span>
                      <div className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {totalCompletedCredits.toFixed(1)}
                      </div>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Target Credits
                      </span>
                      <div className="font-bold text-indigo-600 dark:text-indigo-300 tabular-nums">
                        {totalCredits}
                      </div>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500 dark:text-slate-400">Progress</span>
                      <span className="font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                        {totalCredits > 0
                          ? ((totalCompletedCredits / totalCredits) * 100).toFixed(1)
                          : '0.0'}
                        %
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 dark:bg-slate-800 rounded-full h-2 overflow-hidden mt-1">
                      <div
                        className="bg-indigo-600 h-2 rounded-full"
                        style={{
                          width: `${
                            totalCredits > 0
                              ? Math.min(100, (totalCompletedCredits / totalCredits) * 100)
                              : 0
                          }%`,
                        }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400 mt-2">
                      Spring 2027 (Term 271) &bull; {program.code} Track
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
