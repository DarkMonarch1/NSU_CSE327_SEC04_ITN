'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { AuthGuard } from '@/components/AuthGuard';
import { StudentSidebar } from '@/components/StudentSidebar';
import { api, toCourseSection } from '@/lib/api';
import { CourseSection } from '@/types';
import {
  Search,
  Plus,
  Trash2,
  Save,
  AlertCircle,
  CheckCircle2,
  X,
  MapPin,
  ChevronLeft,
  ChevronRight,
  Loader2
} from 'lucide-react';

const DEPARTMENT_TABS = [
  'All',
  'CSE',
  'EEE/ECE',
  'BBA',
  'MAT/PHY/CHE',
  'ENG/GED',
  'Archived ITN'
] as const;

const GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'D', 'F', 'P'] as const;

const PAGE_LIMIT = 25;

export default function CompletedCoursesPage() {
  const { session, isReady } = useAuth();
  const {
    student,
    sections: fallbackSections,
    refreshAcademicRecord,
    catalogRevision,
    dataSource
  } = useSmartAdvisor();

  // Completed courses state
  const [completedCourses, setCompletedCourses] = useState<Array<{ code: string; grade: string; credits: number }>>([]);
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');

  // Catalog search state
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [page, setPage] = useState<number>(1);
  const [pageItems, setPageItems] = useState<CourseSection[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [loadingCatalog, setLoadingCatalog] = useState<boolean>(true);
  const [selectedGrade, setSelectedGrade] = useState<string>('A');
  const [showAllSections, setShowAllSections] = useState<boolean>(false);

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

  // Debounce search input (300ms) and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch catalog pages
  useEffect(() => {
    let cancelled = false;
    const loadPage = async () => {
      setLoadingCatalog(true);
      try {
        const res = await api.listSectionsPaginated({
          term: '271',
          department: selectedDept,
          search: debouncedSearch,
          page,
          limit: PAGE_LIMIT,
          includeArchived: true
        });
        if (cancelled) return;
        const mapped = (res.items ?? []).map((sec) => toCourseSection(sec));
        setPageItems(mapped);
        setTotalCount(res.total ?? mapped.length);
        setTotalPages(Math.max(1, res.totalPages ?? 1));
      } catch {
        if (cancelled) return;
        // Fallback to local seeded sections
        const q = debouncedSearch.trim().toLowerCase();
        const filtered = fallbackSections.filter((sec) => {
          const matchesSearch =
            !q ||
            sec.courseCode.toLowerCase().includes(q) ||
            sec.courseTitle.toLowerCase().includes(q) ||
            sec.faculty.toLowerCase().includes(q) ||
            sec.room.toLowerCase().includes(q);
          if (!matchesSearch) return false;
          if (selectedDept === 'Archived ITN') return Boolean(sec.isArchived);
          if (selectedDept === 'All') return true;
          if (selectedDept === 'CSE') return sec.courseCode.startsWith('CSE');
          if (selectedDept === 'EEE/ECE') return sec.courseCode.startsWith('EEE') || sec.courseCode.startsWith('ECE');
          if (selectedDept === 'BBA') return sec.department === 'BBA';
          if (selectedDept === 'MAT/PHY/CHE') return sec.courseCode.startsWith('MAT') || sec.department === 'Math & Physics';
          if (selectedDept === 'ENG/GED') return sec.department === 'English & Mod. Lang';
          return true;
        });
        setTotalCount(filtered.length);
        setTotalPages(Math.max(1, Math.ceil(filtered.length / PAGE_LIMIT)));
        setPageItems(filtered.slice((page - 1) * PAGE_LIMIT, page * PAGE_LIMIT));
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    };
    void loadPage();
    return () => { cancelled = true; };
  }, [selectedDept, debouncedSearch, page, catalogRevision, fallbackSections]);

  // Add course to completed list
  const handleAddCourse = (section: CourseSection) => {
    const existing = completedCourses.find(c => c.code === section.courseCode);
    if (existing) return; // Already added

    setCompletedCourses(prev => [...prev, {
      code: section.courseCode,
      grade: selectedGrade,
      credits: Number(section.credits ?? 3)
    }]);
  };

  // Remove course from completed list
  const handleRemoveCourse = (code: string) => {
    setCompletedCourses(prev => prev.filter(c => c.code !== code));
  };

  // Update grade for a completed course
  const handleGradeChange = (code: string, grade: string) => {
    setCompletedCourses(prev => prev.map(c => c.code === code ? { ...c, grade } : c));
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

  // Calculate totals
  const totalCompletedCredits = completedCourses.reduce((sum, c) => sum + Number(c.credits ?? 3), 0);
  const totalCredits = student.creditsTotal;
  const firstName = student.name.split(' ')[0] || 'Student';

  const firstRow = totalCount === 0 ? 0 : (page - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, page * PAGE_LIMIT);

  return (
    <AuthGuard allowedRole="student">
      <div className="flex w-full overflow-x-hidden bg-slate-50 dark:bg-slate-950 min-h-[calc(100vh-2.75rem)]">
        <StudentSidebar />

        <main className="flex-1 min-w-0 w-full p-3 sm:p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto space-y-6">
            {/* Header */}
            <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 tracking-tight">Completed Courses</h2>
                <p className="text-sm text-slate-500">Add courses you have passed & track your progress</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="text-sm text-slate-500">
                  Earned: <span className="font-bold text-slate-900 tabular-nums">{totalCompletedCredits} / {totalCredits} Cr</span>
                </div>
                <button
                  type="button"
                  disabled={isSaving || isLoadingTranscript}
                  onClick={handleSave}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition-colors flex items-center gap-2 ${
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
              {/* Left + Center: Catalog Search & Add Courses */}
              <div className="lg:col-span-2 space-y-5">
                {/* Department Tabs + Search */}
                <div className="space-y-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {DEPARTMENT_TABS.map((dept) => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => { setSelectedDept(dept); setPage(1); }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          selectedDept === dept
                            ? 'bg-nsu-navy text-white shadow-sm'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        {dept}
                      </button>
                    ))}
                  </div>

                  {/* Search Bar */}
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search course code, title, faculty, room..."
                      className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-nsu-teal shadow-sm transition-all"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 text-xs"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {/* Course Catalog Grid */}
                <div className="bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden">
                  <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></div>
                      <h2 className="font-bold text-sm text-slate-900 tracking-tight">
                        NSU Catalog &bull; Term 271
                      </h2>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <label className="text-[11px] text-slate-600 flex items-center gap-1">
                        <input type="checkbox" checked={showAllSections} onChange={(e) => setShowAllSections(e.target.checked)} />
                        Show all 4,270 sections
                      </label>
                      <span className="text-[11px] font-mono text-slate-500">
                        Showing {pageItems.length} sections
                      </span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[760px] text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-50/80 text-slate-500 font-semibold uppercase text-[10px] tracking-wider border-b border-slate-200">
                          <th className="py-3 px-4">Course & Title</th>
                          <th className="py-3 px-3">Faculty & Room</th>
                          <th className="py-3 px-3">Schedule</th>
                          <th className="py-3 px-3">Seats</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {loadingCatalog ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                              Loading catalog...
                            </td>
                          </tr>
                        ) : pageItems.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-slate-400 text-xs">
                              No sections match your current department tab or search query.
                            </td>
                          </tr>
                        ) : (
                          pageItems.map((sec) => {
                            const available = sec.capacity - sec.enrolled;
                            const isFull = available <= 0;
                            const isFew = available > 0 && available <= 5;
                            const percentage = sec.capacity > 0 ? Math.min(100, Math.round((sec.enrolled / sec.capacity) * 100)) : 100;
                            const alreadyAdded = completedCourses.some(c => c.code === sec.courseCode);

                            return (
                              <tr key={sec.id} className={`hover:bg-slate-50/70 transition-colors ${alreadyAdded ? 'bg-emerald-50/30' : ''}`}>
                                <td className="py-3.5 px-4">
                                  <div className="font-bold text-slate-900 text-xs flex items-center gap-1.5 flex-wrap">
                                    {sec.courseCode}
                                    {sec.isArchived && (
                                      <span title={sec.archivedNote} className="text-[9px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 font-semibold">
                                        Archived
                                      </span>
                                    )}
                                    <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 font-mono text-slate-600">
                                      Sec {sec.sectionNumber}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                    {sec.courseTitle}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-medium text-slate-800 truncate max-w-[150px]">
                                    {sec.faculty}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1 font-mono">
                                    <MapPin className="w-3 h-3 text-slate-400" />
                                    {sec.room || 'TBA'}
                                  </div>
                                </td>

                                <td className="py-3.5 px-3">
                                  <div className="font-semibold text-slate-700">{sec.days || 'TBA'}</div>
                                  <div className="text-[11px] text-slate-500 font-mono">{sec.timeSlot || 'TBA'}</div>
                                </td>

                                <td className="py-3.5 px-3 min-w-[160px]">
                                  <div className="flex items-center justify-between text-[11px] mb-1 font-mono">
                                    <span className="font-bold tabular-nums">
                                      {String(available).padStart(2, '0')}/{sec.capacity}
                                    </span>
                                    <span
                                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                        isFull
                                          ? 'bg-rose-100 text-rose-700'
                                          : isFew
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-100 text-emerald-800'
                                      }`}>
                                      {isFull ? 'Full (0 Left)' : isFew ? 'Few Seats' : 'Available'}
                                    </span>
                                  </div>

                                  <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                                    <div
                                      className={`h-1.5 rounded-full transition-all duration-300 ${
                                        isFull
                                          ? 'bg-rose-500'
                                          : isFew
                                          ? 'bg-amber-500'
                                          : 'bg-emerald-500'
                                      }`}
                                      style={{ width: `${percentage}%` }}
                                    ></div>
                                  </div>
                                </td>

                                <td className="py-3.5 px-4 text-right">
                                  {alreadyAdded ? (
                                    <button
                                      type="button"
                                      className="px-3 py-1.5 rounded-lg bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-not-allowed flex items-center gap-1 ml-auto"
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>Added</span>
                                    </button>
                                  ) : (
                                    <div className="flex items-center gap-2 ml-auto">
                                      <select
                                        value={selectedGrade}
                                        onChange={(e) => setSelectedGrade(e.target.value)}
                                        className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                                      >
                                        {GRADE_OPTIONS.map(g => (
                                          <option key={g} value={g}>{g}</option>
                                        ))}
                                      </select>
                                      <button
                                        type="button"
                                        onClick={() => handleAddCourse(sec)}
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
                  <div className="p-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
                    <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                      Page {page} of {totalPages}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={page <= 1 || loadingCatalog}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={page >= totalPages || loadingCatalog}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                      >
                        Next
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Completed Courses List */}
              <div className="lg:col-span-1 space-y-5">
                {/* Current Transcript */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-bold text-sm text-slate-900 tracking-tight">Your Transcript</h3>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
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
                      No completed courses yet. Search the catalog and add courses.
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {completedCourses.map((course) => (
                        <div key={course.code} className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
                          <div className="space-y-0.5 flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-xs text-slate-900 truncate">{course.code}</span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 font-mono text-slate-600">
                                {Number(course.credits ?? 3).toFixed(1)} Cr
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">Grade: {course.grade}</div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <select
                              value={course.grade}
                              onChange={(e) => handleGradeChange(course.code, e.target.value)}
                              className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-nsu-teal"
                            >
                              {GRADE_OPTIONS.map(g => (
                                <option key={g} value={g}>{g}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveCourse(course.code)}
                              className="text-slate-400 hover:text-rose-600 p-1 rounded-md hover:bg-white transition-colors"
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
                  <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Total Completed Credits</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {totalCompletedCredits.toFixed(1)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Degree Progress</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {(totalCompletedCredits / totalCredits * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full"
                        style={{ width: `${Math.min(100, totalCompletedCredits / totalCredits * 100)}%` }}
                      ></div>
                    </div>
                  </div>
                </div>

                {/* Quick Stats */}
                <div className="bg-white rounded-2xl p-5 border border-slate-200/90 shadow-sm">
                  <h3 className="text-sm font-semibold text-slate-700 uppercase tracking-wider mb-3">Degree Progress</h3>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-xs text-slate-500">Completed Credits</span>
                      <span className="font-bold text-slate-800 tabular-nums">{totalCompletedCredits.toFixed(1)}</span>
                    </div>
                    <div>
                      <span className="text-xs text-slate-500">Target Credits</span>
                      <span className="font-bold text-indigo-600 tabular-nums">{totalCredits}</span>
                    </div>
                  </div>
                  <div className="pt-3 border-t border-slate-100">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Progress</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {(totalCompletedCredits / totalCredits * 100).toFixed(1)}%
                      </span>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full"
                        style={{ width: `${Math.min(100, totalCompletedCredits / totalCredits * 100)}%` }}
                      ></div>
                    </div>
                    <div className="text-[10px] text-slate-400">Spring 2027 (Term 271) &bull; Systems Track</div>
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