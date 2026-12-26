'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AuthGuard } from '@/components/AuthGuard';
import { NsuSeal } from '@/components/brand/BrandLogo';
import { useAuth } from '@/hooks/useAuth';
import { api, NsuProgramRegistry, resolveNsuCredits } from '@/lib/api';
import {
  COURSE_CATEGORY_DEFINITIONS,
  CourseCategoryId,
  CourseCategoryProgram,
  matchesCourseCategory,
} from '@/lib/course-categories';
import { completedCourseColor } from '@/lib/course-state';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { deriveHonestCurriculumBuckets } from '../v5/curriculum';
import { AnimatedCrestShell, useAnimatedCrestShell } from './AnimatedCrestShell';
import {
  AnimatedNumber,
  AnimatedStepper,
  MetricSparkBars,
  SegmentedTickMeter,
} from './AnimatedWidgets';
import { CrestCatalogIcon } from './CrestIcons';

const GRADE_OPTIONS = [
  'A',
  'A-',
  'B+',
  'B',
  'B-',
  'C+',
  'C',
  'C-',
  'D+',
  'D',
  'F',
  'I',
  'W',
  'Waiver',
] as const;

const PASSING_GRADES = new Set([
  'A',
  'A-',
  'B+',
  'B',
  'B-',
  'C+',
  'C',
  'C-',
  'D+',
  'D',
  'WAIVER',
]);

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

const PAGE_LIMIT = 24;

type TranscriptFilter = 'all' | 'a' | 'bc' | 'retake';

interface UniqueCourse {
  code: string;
  title: string;
  credits: number;
  department: string;
  prerequisiteCodes: string[];
  minCreditsRequired?: number;
}

interface CompletedCourseEntry {
  code: string;
  grade: string;
  credits: number;
  title?: string;
  isWaiver?: boolean;
  isCustom?: boolean;
}

function sortByCourseCode(a: UniqueCourse, b: UniqueCourse): number {
  return a.code.localeCompare(b.code, undefined, { numeric: true });
}

function serializeTranscript(list: ReadonlyArray<CompletedCourseEntry>): string {
  return JSON.stringify(
    [...list]
      .map((c) => ({
        code: c.code.trim().toUpperCase(),
        grade: c.grade.trim().toUpperCase(),
        credits: Number(c.credits ?? 3),
      }))
      .sort((a, b) => a.code.localeCompare(b.code))
  );
}

function gradeTierClass(grade: string): 'tier-a' | 'tier-b' | 'tier-c' | 'tier-retake' {
  const g = grade.trim().toUpperCase();
  if (g === 'A' || g === 'A-' || g === 'WAIVER') return 'tier-a';
  if (g === 'B+' || g === 'B' || g === 'B-') return 'tier-b';
  if (g === 'F' || g === 'I' || g === 'W' || g === 'D' || g === 'D+') return 'tier-retake';
  return 'tier-c';
}

function tileStateClass(state: 'new' | 'locked' | 'retake' | 'prerequisite-locked'): string {
  switch (state) {
    case 'locked':
      return 'state-locked';
    case 'retake':
      return 'state-retake';
    case 'prerequisite-locked':
      return 'state-prereq';
    default:
      return '';
  }
}

/* Compact 30-Tick Radial CGPA Arc */
const MINI_TICKS = 30;
const MINI_CX = 90;
const MINI_CY = 82;
const MINI_R_IN = 56;
const MINI_R_OUT = 70;
const MINI_START_DEG = -194;
const MINI_SWEEP_DEG = 208;

function CompactCgpaGauge({ cgpa }: { cgpa: number }) {
  const prefersReduced = useReducedMotion();
  const safeGpa = Math.max(0, Math.min(4.0, cgpa));
  const activeCount = Math.round((safeGpa / 4.0) * MINI_TICKS);

  const ticks = useMemo(
    () =>
      Array.from({ length: MINI_TICKS }, (_, idx) => {
        const angleDeg = MINI_START_DEG + (idx / (MINI_TICKS - 1)) * MINI_SWEEP_DEG;
        const rad = (angleDeg * Math.PI) / 180;
        const isTip = idx === Math.max(0, activeCount - 1) && activeCount > 0;
        const outerR = isTip ? MINI_R_OUT + 3.5 : MINI_R_OUT;
        return {
          idx,
          x1: MINI_CX + Math.cos(rad) * MINI_R_IN,
          y1: MINI_CY + Math.sin(rad) * MINI_R_IN,
          x2: MINI_CX + Math.cos(rad) * outerR,
          y2: MINI_CY + Math.sin(rad) * outerR,
          isActive: idx < activeCount,
          isTip,
        };
      }),
    [activeCount]
  );

  return (
    <div className="crest-mini-gauge-wrap">
      <svg viewBox="0 0 180 98" className="crest-gauge-svg" aria-hidden="true">
        {ticks.map((t) => (
          <motion.line
            key={t.idx}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            strokeWidth={t.isTip ? 3 : t.isActive ? 2.4 : 1.8}
            strokeLinecap="round"
            className={
              t.isTip
                ? 'crest-gauge-tick tip'
                : t.isActive
                  ? 'crest-gauge-tick active'
                  : 'crest-gauge-tick'
            }
            initial={prefersReduced ? false : { opacity: 0.16 }}
            animate={{ opacity: t.isActive ? 1 : 0.24 }}
            transition={
              prefersReduced
                ? { duration: 0 }
                : { duration: 0.2, delay: t.isActive ? 0.04 + t.idx * 0.01 : 0 }
            }
          />
        ))}
      </svg>
      <div className="crest-mini-gauge-readout">
        <div className="crest-mini-gauge-num">
          <AnimatedNumber value={cgpa} decimals={2} />
        </div>
        <div className="crest-subtle">CGPA</div>
      </div>
    </div>
  );
}

export function CompletedCoursesAnimated() {
  return (
    <AuthGuard allowedRole="student">
      <AnimatedCrestShell activeNav="completed">
        <CompletedCoursesAnimatedContent />
      </AnimatedCrestShell>
    </AuthGuard>
  );
}

function CompletedCoursesAnimatedContent() {
  const prefersReduced = useReducedMotion();
  const { session, isReady } = useAuth();
  const {
    student,
    sections: fallbackSections,
    stagedSections,
    refreshAcademicRecord,
    catalogRevision,
  } = useSmartAdvisor();
  const {
    programRegistry: shellProgramRegistry,
    maxCredits,
    targetSemestersRemaining,
    setTargetSemestersRemaining,
    handleSaveGraduationTarget: saveShellGraduationTarget,
    savingGraduationTarget,
    graduationTargetNotice,
  } = useAnimatedCrestShell();

  const [completedCourses, setCompletedCourses] = useState<CompletedCourseEntry[]>(() =>
    (student.completedCourses ?? []).map((c) => ({
      code: c.code,
      grade: c.grade,
      credits: resolveNsuCredits(c.code, 3),
    }))
  );
  const [savedSignature, setSavedSignature] = useState<string>(() =>
    serializeTranscript(
      (student.completedCourses ?? []).map((c) => ({
        code: c.code,
        grade: c.grade,
        credits: resolveNsuCredits(c.code, 3),
      }))
    )
  );
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customCode, setCustomCode] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCredits, setCustomCredits] = useState('3');
  const [customGrade, setCustomGrade] = useState<string>('A');
  const [customError, setCustomError] = useState<string | null>(null);

  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle');
  const [localTargetNotice, setLocalTargetNotice] = useState<string | null>(null);

  const [courses, setCourses] = useState<UniqueCourse[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [localProgramRegistry, setLocalProgramRegistry] = useState<NsuProgramRegistry | null>(
    null
  );

  const programRegistry = shellProgramRegistry ?? localProgramRegistry;

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CourseCategoryId>('all');
  const [transcriptFilter, setTranscriptFilter] = useState<TranscriptFilter>('all');
  const [page, setPage] = useState(1);
  const [courseGrades, setCourseGrades] = useState<Record<string, string>>({});
  const [showAllElectives, setShowAllElectives] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isReady || !session?.token) return;
    let active = true;
    const loadTranscript = async () => {
      try {
        const res = await api.getStudentTranscript(session.token);
        if (!active) return;
        const list = res.record.completedCourses || [];
        setCompletedCourses(list);
        setSavedSignature(serializeTranscript(list));
      } catch (err) {
        console.error('Failed to load transcript:', err);
      } finally {
        if (active) setIsLoadingTranscript(false);
      }
    };
    void loadTranscript();
    return () => {
      active = false;
    };
  }, [isReady, session?.token]);

  useEffect(() => {
    if (shellProgramRegistry) return;
    let cancelled = false;
    api
      .listNsuPrograms()
      .then((registry) => {
        if (!cancelled) setLocalProgramRegistry(registry);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [shellProgramRegistry]);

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
            prerequisiteCodes: (course.prerequisiteCodes ?? []).map((p) =>
              p.trim().toUpperCase()
            ),
            minCreditsRequired: course.minCreditsRequired,
          });
        }
      } catch {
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
          total + (matchesCourseCategory(definition.id, course.code, program) ? 1 : 0),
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

  // Live 5-column Grade Spectrum computed from transcript
  const gradeSpectrum = useMemo(() => {
    let a = 0;
    let aMinus = 0;
    let bPlus = 0;
    let b = 0;
    let other = 0;
    for (const c of completedCourses) {
      const g = String(c.grade ?? '').trim().toUpperCase();
      if (g === 'A') a += 1;
      else if (g === 'A-') aMinus += 1;
      else if (g === 'B+') bPlus += 1;
      else if (g === 'B' || g === 'B-') b += 1;
      else other += 1;
    }
    const maxCount = Math.max(1, a, aMinus, bPlus, b, other);
    return [
      { key: 'A', label: 'A', count: a, pct: (a / maxCount) * 100, highlight: true },
      { key: 'A-', label: 'A-', count: aMinus, pct: (aMinus / maxCount) * 100, highlight: true },
      { key: 'B+', label: 'B+', count: bPlus, pct: (bPlus / maxCount) * 100, highlight: false },
      { key: 'B', label: 'B', count: b, pct: (b / maxCount) * 100, highlight: false },
      { key: 'Other', label: 'Other', count: other, pct: (other / maxCount) * 100, highlight: false },
    ];
  }, [completedCourses]);

  const curriculumBuckets = useMemo(
    () =>
      deriveHonestCurriculumBuckets(
        completedCourses.map((c) => ({
          code: c.code,
          grade: c.grade,
          credits: c.credits,
          title: c.title,
        })),
        student.creditsTotal,
        earnedCredits,
        stagedSections,
        {
          code: program.code,
          department: program.department,
          requiredCredits: program.requiredCredits,
          corePrefixes: program.corePrefixes,
        }
      ),
    [completedCourses, student.creditsTotal, earnedCredits, stagedSections, program]
  );

  const passedCourseCodes = useMemo(
    () =>
      new Set(
        completedCourses
          .filter((course) => PASSING_GRADES.has(String(course.grade ?? '').toUpperCase()))
          .map((course) => course.code.trim().toUpperCase())
      ),
    [completedCourses]
  );

  const hasUnsavedChanges = useMemo(() => {
    if (isLoadingTranscript) return false;
    return serializeTranscript(completedCourses) !== savedSignature;
  }, [completedCourses, savedSignature, isLoadingTranscript]);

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

  const filteredTranscript = useMemo(() => {
    if (transcriptFilter === 'all') return completedCourses;
    return completedCourses.filter((c) => {
      const tier = gradeTierClass(c.grade);
      if (transcriptFilter === 'a') return tier === 'tier-a';
      if (transcriptFilter === 'bc') return tier === 'tier-b' || tier === 'tier-c';
      return tier === 'tier-retake';
    });
  }, [completedCourses, transcriptFilter]);

  const totalCount = filteredCourses.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_LIMIT));
  const currentPage = Math.min(page, totalPages);
  const pageItems = useMemo(
    () => filteredCourses.slice((currentPage - 1) * PAGE_LIMIT, currentPage * PAGE_LIMIT),
    [filteredCourses, currentPage]
  );

  const handleAddCourse = (course: UniqueCourse) => {
    const existing = completedCourses.find(
      (c) => c.code.trim().toUpperCase() === course.code.trim().toUpperCase()
    );
    if (existing) return;

    const grade = courseGrades[course.code] ?? 'A';
    setCompletedCourses((prev) => [
      {
        code: course.code,
        title: course.title,
        grade,
        isWaiver: grade === 'Waiver',
        credits: resolveNsuCredits(course.code, course.credits),
      },
      ...prev,
    ]);
  };

  const handleRemoveCourse = (code: string) => {
    setCompletedCourses((prev) =>
      prev.filter((c) => c.code.trim().toUpperCase() !== code.trim().toUpperCase())
    );
  };

  const handleGradeChange = (code: string, grade: string) => {
    setCompletedCourses((prev) =>
      prev.map((c) =>
        c.code.trim().toUpperCase() === code.trim().toUpperCase()
          ? { ...c, grade, isWaiver: grade === 'Waiver' }
          : c
      )
    );
  };

  const handleAddCustomCourse = () => {
    const code = customCode.trim().toUpperCase().replace(/[-\s]+/g, ' ');
    const title = customTitle.trim();
    const credits = Number(customCredits);

    if (!code || !/^[A-Z]{2,5}\s?\d{3}[A-Z]?$/.test(code)) {
      setCustomError('Enter a valid course code (e.g. CSE 499A or ENG 102).');
      return;
    }
    if (!title) {
      setCustomError('Enter the course title.');
      return;
    }
    if (!Number.isFinite(credits) || credits < 0 || credits > 30) {
      setCustomError('Enter valid credits between 0 and 30.');
      return;
    }
    if (completedCourses.some((course) => course.code.trim().toUpperCase() === code)) {
      setCustomError(`${code} is already in your transcript.`);
      return;
    }

    setCustomError(null);
    setCompletedCourses((previous) => [
      {
        code,
        title,
        credits,
        grade: customGrade,
        isWaiver: customGrade === 'Waiver',
        isCustom: true,
      },
      ...previous,
    ]);
    setCustomCode('');
    setCustomTitle('');
    setCustomCredits('3');
    setShowCustomForm(false);
  };

  const handleSave = async () => {
    if (!session?.token) return;
    setIsSaving(true);
    setSaveStatus('saving');
    try {
      const saved = await api.saveStudentTranscript(session.token, completedCourses);
      const nextList = saved?.record?.completedCourses ?? completedCourses;
      setCompletedCourses(nextList);
      setSavedSignature(serializeTranscript(nextList));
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
    setLocalTargetNotice(null);
    await saveShellGraduationTarget();
  };

  const targetNotice = localTargetNotice ?? graduationTargetNotice;

  const handleRds3Upload = async (file: File | null | undefined) => {
    if (!file || !session?.token) return;
    setIsImporting(true);
    setImportError(null);
    setImportStatus(null);
    try {
      const res = await api.importRds3Pdf(session.token, file);
      if (res?.record?.completedCourses) {
        setCompletedCourses(res.record.completedCourses);
        setSavedSignature(serializeTranscript(res.record.completedCourses));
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

  const totalCredits = student.creditsTotal;
  const remainingCredits = Math.max(0, Number((totalCredits - earnedCredits).toFixed(1)));
  const targetSemesters = Math.max(1, targetSemestersRemaining);
  const paceCreditsPerSem =
    remainingCredits > 0 ? Math.ceil(remainingCredits / targetSemesters) : 0;
  const paceExceedsCap = paceCreditsPerSem > maxCredits;
  const paceCapRatio = Math.min(1, paceCreditsPerSem / Math.max(1, maxCredits));
  const progressPercent =
    totalCredits > 0 ? Math.min(100, (earnedCredits / totalCredits) * 100) : 0;
  const firstRow = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, currentPage * PAGE_LIMIT);

  const bucketSummary = useMemo(
    () => [
      { label: 'Core', earned: curriculumBuckets.core.earned, req: curriculumBuckets.core.req },
      { label: 'Math & Sci', earned: curriculumBuckets.mathSci.earned, req: curriculumBuckets.mathSci.req },
      { label: 'GED', earned: curriculumBuckets.ged.earned, req: curriculumBuckets.ged.req },
      { label: `${program.code} Trail`, earned: curriculumBuckets.trail.earned, req: curriculumBuckets.trail.req },
    ],
    [curriculumBuckets, program.code]
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
      className="crest-comp-wrap"
    >
      {/* TOP VISUAL BENTO: Degree Journey Hero | CGPA & Grade Spectrum | Graduation Pace */}
      <div className="crest-comp-bento">
        {/* 1. Degree Journey Hero */}
        <section className="crest-comp-hero">
          <div className="crest-comp-hero-top">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <NsuSeal size={19} tone="auto" />
              <h1 className="crest-hero-title">Completed Courses</h1>
              {hasUnsavedChanges && (
                <span role="status" className="crest-status-badge gold">
                  Unsaved changes
                </span>
              )}
              {saveStatus === 'success' && (
                <span className="crest-status-badge ok">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Saved
                </span>
              )}
              {saveStatus === 'error' && (
                <span className="crest-status-badge bad">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Save failed
                </span>
              )}
            </div>

            <div className="crest-sched-actions">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => void handleRds3Upload(e.target.files?.[0])}
              />
              <motion.button
                type="button"
                whileTap={isImporting || isLoadingTranscript ? undefined : { scale: 0.96 }}
                disabled={isImporting || isLoadingTranscript}
                onClick={() => fileInputRef.current?.click()}
                className="crest-pill-soft"
              >
                {isImporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Importing…</span>
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" />
                    <span>Upload NSU RDS3 Grade History PDF</span>
                  </>
                )}
              </motion.button>

              <motion.button
                type="button"
                whileTap={isSaving || isLoadingTranscript ? undefined : { scale: 0.96 }}
                disabled={isSaving || isLoadingTranscript}
                onClick={() => void handleSave()}
                className={hasUnsavedChanges ? 'crest-pill-gold' : 'crest-pill-dark'}
              >
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Saving…</span>
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    <span>{hasUnsavedChanges ? 'Save Transcript*' : 'Save Transcript'}</span>
                  </>
                )}
              </motion.button>
            </div>
          </div>

          <div className="crest-comp-big-row">
            <div>
              <div className="crest-subtle">{program.code} Degree Progress</div>
              <div className="crest-comp-display-num crest-tabular" style={{ marginTop: 3 }}>
                <AnimatedNumber value={earnedCredits} decimals={1} />
                <span className="crest-sheet-credit-cap"> / {totalCredits} Cr</span>
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <span className="crest-status-badge gold crest-tabular">
                <AnimatedNumber value={progressPercent} decimals={1} suffix="%" /> complete
              </span>
              <div className="crest-subtle crest-tabular" style={{ marginTop: 4 }}>
                <AnimatedNumber value={remainingCredits} decimals={1} suffix=" Cr remaining" />
              </div>
            </div>
          </div>

          <SegmentedTickMeter
            ratio={totalCredits > 0 ? earnedCredits / totalCredits : 0}
            tickCount={40}
          />

          <div className="crest-comp-buckets">
            {bucketSummary.map((b) => {
              const pct = Math.min(100, Math.round((b.earned / Math.max(1, b.req)) * 100));
              return (
                <div key={b.label} className="crest-comp-bucket">
                  <div className="crest-comp-bucket-top">
                    <span style={{ fontWeight: 600 }}>{b.label}</span>
                    <span className="crest-subtle crest-tabular">
                      {Math.round(b.earned)}/{b.req}
                    </span>
                  </div>
                  <div className="crest-comp-bucket-bar">
                    <motion.div
                      className="crest-comp-bucket-fill"
                      initial={prefersReduced ? false : { width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={{ duration: 0.4, ease: [0.2, 0, 0, 1] }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 2. Living CGPA Arc & Grade Distribution Spectrum */}
        <section className="crest-comp-gpa">
          <div className="crest-card-head" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="crest-card-title">Grade Profile</h2>
              <p className="crest-subtle crest-tabular">
                {completedCourses.length} recorded
              </p>
            </div>
            <span className={`crest-status-badge ${computedCgpa >= 3.5 ? 'gold' : ''}`}>
              {computedCgpa >= 3.5 ? 'Merit Tier' : student.standing}
            </span>
          </div>

          <div className="crest-comp-gpa-body">
            <CompactCgpaGauge cgpa={computedCgpa} />

            <div className="crest-grade-spectrum" aria-label="Grade distribution">
              <div className="crest-spectrum-bars">
                {gradeSpectrum.map((bar, idx) => (
                  <div key={bar.key} className="crest-spectrum-col">
                    <span className="crest-spectrum-cnt crest-tabular">{bar.count}</span>
                    <div className="crest-spectrum-track">
                      <motion.div
                        className={`crest-spectrum-fill ${bar.highlight ? 'gold' : ''}`}
                        initial={prefersReduced ? false : { height: 4 }}
                        animate={{
                          height: bar.count > 0 ? Math.max(10, Math.round((bar.pct / 100) * 60)) : 4,
                        }}
                        transition={
                          prefersReduced
                            ? { duration: 0.1 }
                            : {
                                type: 'spring',
                                stiffness: 300,
                                damping: 26,
                                delay: idx * 0.03,
                              }
                        }
                      />
                    </div>
                    <span className="crest-spectrum-lbl">{bar.label}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="crest-comp-gpa-foot">
            <span className="crest-status-badge gold crest-tabular">
              {gradeSpectrum[0].count + gradeSpectrum[1].count} A-Range
            </span>
            <span className="crest-status-badge crest-tabular">
              {gradeSpectrum[2].count + gradeSpectrum[3].count} B-Range
            </span>
          </div>
        </section>

        {/* 3. Graduation Pace Studio */}
        <section className="crest-comp-pace">
          <div className="crest-card-head" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="crest-card-title">Graduation Pace</h2>
              <p className="crest-subtle crest-tabular">
                {session?.batchCode ? `Batch ${session.batchCode}` : `${program.code} Track`}
                {session?.academicSystem ? ` · ${session.academicSystem}` : ''}
              </p>
            </div>
            <span className="crest-status-badge crest-tabular">Cap {maxCredits} Cr</span>
          </div>

          <div className="crest-pace-mid">
            <div className="crest-metric-row">
              <div className="crest-comp-display-num crest-tabular">
                ~<AnimatedNumber value={paceCreditsPerSem} />
                <span className="crest-sheet-credit-cap">Cr/sem</span>
              </div>
              <MetricSparkBars
                ratio={paceCapRatio}
                tone={paceExceedsCap ? 'navy' : 'gold'}
                bars={5}
              />
            </div>

            <div className="crest-pace-meter-box">
              <div className="crest-pace-meter-head crest-tabular">
                <span className="crest-subtle">
                  {targetSemestersRemaining}{' '}
                  {targetSemestersRemaining === 1 ? 'semester' : 'semesters'} left
                </span>
                <span className={`crest-status-badge ${paceExceedsCap ? 'bad' : 'gold'}`}>
                  {remainingCredits === 0
                    ? 'Complete'
                    : paceExceedsCap
                      ? `Above ${maxCredits} Cr cap`
                      : 'Within cap'}
                </span>
              </div>
              <div className="crest-comp-bucket-bar" aria-hidden="true">
                <motion.div
                  className={`crest-comp-bucket-fill ${paceExceedsCap ? 'is-over' : ''}`}
                  initial={prefersReduced ? false : { width: 0 }}
                  animate={{ width: `${Math.round(paceCapRatio * 100)}%` }}
                  transition={{ duration: 0.35, ease: [0.2, 0, 0, 1] }}
                />
              </div>
            </div>
          </div>

          <AnimatedStepper
            value={targetSemestersRemaining}
            min={1}
            max={15}
            onChange={(next) => {
              setTargetSemestersRemaining(next);
              setLocalTargetNotice('');
            }}
            onSave={() => void handleSaveGraduationTarget()}
            saving={savingGraduationTarget}
            savedNotice={targetNotice || null}
          />
        </section>
      </div>

      {/* Import Status / Error Banner */}
      <AnimatePresence>
        {(importStatus || importError) && (
          <motion.div
            key="import-banner"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            role="status"
            className={`crest-banner ${importError ? 'error' : 'success'}`}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              {importError ? (
                <AlertCircle className="h-4 w-4 shrink-0" />
              ) : (
                <FileText className="h-4 w-4 shrink-0" />
              )}
              <span>{importError ?? importStatus}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setImportError(null);
                setImportStatus(null);
              }}
              className="crest-text-link"
            >
              Dismiss
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MAIN 2-COLUMN STUDIO: Unified Course Logger (Left) | Sticky Visual Transcript (Right) */}
      <div className="crest-comp-workspace">
        {/* Left: Unified Course Logger Studio */}
        <section className="crest-comp-logger">
          <div className="crest-card-head" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="crest-clearance-icon info">
                <CrestCatalogIcon size={17} />
              </span>
              <div>
                <h2 className="crest-card-title">NSU Course Logger</h2>
                <p className="crest-subtle crest-tabular">
                  Showing {firstRow}-{endRow} of {totalCount}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {selectedCategory === 'department-trail' && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAllElectives((prev) => !prev);
                    setPage(1);
                  }}
                  className={showAllElectives ? 'crest-pill-gold' : 'crest-pill-soft'}
                  style={{ height: 34, padding: '0 13px', fontSize: '0.8125rem' }}
                >
                  {showAllElectives ? 'Prerequisite-Eligible Only' : 'Show All'}
                </button>
              )}

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setShowCustomForm((prev) => !prev)}
                className="crest-pill-soft"
                style={{ height: 34, padding: '0 13px', fontSize: '0.8125rem' }}
              >
                {showCustomForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                <span>Custom / Waived</span>
              </motion.button>
            </div>
          </div>

          {/* Inline Animated Custom Course Drawer */}
          <AnimatePresence>
            {showCustomForm && (
              <motion.div
                key="custom-drawer"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6, transition: { duration: 0.14 } }}
                transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                className="crest-comp-custom-drawer"
              >
                <div className="crest-comp-custom-grid">
                  <input
                    aria-label="Custom course code"
                    value={customCode}
                    onChange={(event) => {
                      setCustomCode(event.target.value);
                      if (customError) setCustomError(null);
                    }}
                    placeholder="Code (e.g. ENG 102)"
                    className="crest-comp-input crest-native"
                  />
                  <input
                    aria-label="Custom course title"
                    value={customTitle}
                    onChange={(event) => {
                      setCustomTitle(event.target.value);
                      if (customError) setCustomError(null);
                    }}
                    placeholder="Course title"
                    className="crest-comp-input crest-native"
                  />
                  <input
                    aria-label="Course credits"
                    type="number"
                    min="0"
                    max="30"
                    step="0.5"
                    value={customCredits}
                    onChange={(event) => {
                      setCustomCredits(event.target.value);
                      if (customError) setCustomError(null);
                    }}
                    className="crest-comp-input crest-tabular crest-native"
                  />
                  <div style={{ display: 'flex', gap: 6 }}>
                    <select
                      aria-label="Course grade"
                      value={customGrade}
                      onChange={(event) => setCustomGrade(event.target.value)}
                      className="crest-comp-select crest-native"
                    >
                      {GRADE_OPTIONS.map((grade) => (
                        <option key={grade} value={grade}>
                          {grade}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddCustomCourse}
                      className="crest-pill-dark"
                      style={{ height: 36, padding: '0 14px' }}
                    >
                      Add
                    </button>
                  </div>
                </div>
                {customError && (
                  <p
                    role="alert"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.8125rem',
                      fontWeight: 600,
                      color: 'var(--c-bad-tx)',
                      margin: 0,
                    }}
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{customError}</span>
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Animated Sliding 6 Category Pills */}
          <div className="crest-dept-strip">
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
                  className={`crest-dept-btn ${isActive ? 'active' : ''}`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="crest-comp-cat"
                      className="crest-pill-tab-bg"
                      transition={{ type: 'spring', duration: 0.35, bounce: 0 }}
                    />
                  )}
                  <span
                    className="crest-seg-lbl"
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <span>
                      {definition.id === 'department-trail'
                        ? `${program.code} Trail Courses`
                        : definition.label}
                    </span>
                    <span className="crest-tabular" style={{ opacity: 0.78 }}>
                      {categoryCounts[definition.id]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sculpted Search Bar */}
          <div className="crest-comp-search-wrap">
            <span className="crest-comp-search-ic">
              <Search className="h-4 w-4" />
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search course code or title (e.g. CSE 327, Software Engineering)…"
              aria-label="Search unique courses"
              className="crest-comp-search-input crest-native"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setPage(1);
                }}
                className="crest-text-link"
                style={{ position: 'absolute', right: 14 }}
              >
                Clear
              </button>
            )}
          </div>

          {/* 2-Column Sculpted Course Tile Grid */}
          {loadingCatalog ? (
            <div className="crest-deck-empty">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="crest-subtle">Loading NSU courses…</span>
            </div>
          ) : pageItems.length === 0 ? (
            <div className="crest-deck-empty">
              <p className="crest-subtle">
                No courses match your current category or search query.
              </p>
            </div>
          ) : (
            <div className="crest-comp-grid">
              {pageItems.map((course) => {
                const loggedCourse = completedCourses.find(
                  (c) => c.code.trim().toUpperCase() === course.code.trim().toUpperCase()
                );
                const missingPrereqList = course.prerequisiteCodes.filter(
                  (code) => !passedCourseCodes.has(code.trim().toUpperCase())
                );
                const missingPrerequisites = missingPrereqList.length > 0;
                const belowCreditFloor =
                  course.minCreditsRequired !== undefined &&
                  earnedCredits < course.minCreditsRequired;
                const prereqHint = missingPrerequisites
                  ? `Requires: ${missingPrereqList.join(', ')}`
                  : belowCreditFloor
                    ? `Requires ${course.minCreditsRequired}+ Cr`
                    : '';
                const courseState = loggedCourse
                  ? completedCourseColor(loggedCourse.grade)
                  : missingPrerequisites || belowCreditFloor
                    ? 'prerequisite-locked'
                    : 'new';
                const alreadyLogged = Boolean(loggedCourse);
                const selectedGrade = courseGrades[course.code] ?? 'A';
                const shortDept = course.code.split(' ')[0]?.slice(0, 3) || 'NSU';

                return (
                  <div
                    key={course.code}
                    className={`crest-comp-tile ${tileStateClass(courseState)}`}
                  >
                    <div className="crest-comp-tile-head">
                      <span className="crest-comp-mono">{shortDept}</span>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="crest-pill-code crest-tabular">{course.code}</span>
                          <span className="crest-subtle crest-tabular" style={{ fontWeight: 600 }}>
                            {course.credits.toFixed(1)} Cr
                          </span>
                        </div>
                        <div className="crest-comp-tile-title" title={course.title}>
                          {course.title}
                        </div>
                      </div>
                    </div>

                    <div className="crest-comp-tile-foot">
                      {alreadyLogged ? (
                        <span className="crest-status-badge ok crest-tabular" style={{ marginLeft: 'auto' }}>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>Logged · {loggedCourse?.grade}</span>
                        </span>
                      ) : (
                        <>
                          {courseState === 'prerequisite-locked' ? (
                            <span className="crest-prereq-pill" title={prereqHint}>
                              {missingPrereqList.length > 0
                                ? `Prereq · ${missingPrereqList[0]}`
                                : `${course.minCreditsRequired}+ Cr`}
                            </span>
                          ) : (
                            <span />
                          )}
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <select
                              value={selectedGrade}
                              onChange={(e) =>
                                setCourseGrades((prev) => ({
                                  ...prev,
                                  [course.code]: e.target.value,
                                }))
                              }
                              aria-label={`Grade for ${course.code}`}
                              className="crest-comp-select crest-native"
                              style={{ height: 32, padding: '0 8px' }}
                            >
                              {GRADE_OPTIONS.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                            <motion.button
                              type="button"
                              whileTap={{ scale: 0.96 }}
                              onClick={() => handleAddCourse(course)}
                              className="crest-pill-dark"
                              style={{ height: 32, padding: '0 13px', fontSize: '0.8125rem' }}
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add</span>
                            </motion.button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Footer */}
          <div className="crest-page-bar">
            <span className="crest-tabular">
              Page {currentPage} of {totalPages}
            </span>
            <div className="crest-pager">
              <button
                type="button"
                disabled={currentPage <= 1 || loadingCatalog}
                onClick={() => setPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
                className="crest-pill-soft"
                style={{ height: 32, padding: '0 12px', fontSize: '0.8125rem' }}
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages || loadingCatalog}
                onClick={() =>
                  setPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))
                }
                className="crest-pill-soft"
                style={{ height: 32, padding: '0 12px', fontSize: '0.8125rem' }}
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </section>

        {/* Right: Sticky Visual Transcript Deck */}
        <section className="crest-comp-transcript">
          <div className="crest-card-head" style={{ alignItems: 'center' }}>
            <div>
              <h2 className="crest-card-title">Your Transcript</h2>
              <p className="crest-subtle crest-tabular">
                {completedCourses.length} courses · {earnedCredits.toFixed(1)} Cr
              </p>
            </div>
          </div>

          {/* Quick Grade-Tier Filter Pills */}
          <div className="crest-filter-pills" role="tablist" aria-label="Filter transcript by grade">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'a', label: 'A-Range' },
                { id: 'bc', label: 'B / C' },
                { id: 'retake', label: 'Retake' },
              ] as const
            ).map((tab) => {
              const active = transcriptFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTranscriptFilter(tab.id)}
                  className={`crest-pill-tab ${active ? 'active' : ''}`}
                >
                  {active && (
                    <motion.span
                      layoutId="crest-tx-filter"
                      className="crest-pill-tab-bg"
                      transition={{ type: 'spring', duration: 0.3, bounce: 0 }}
                    />
                  )}
                  <span className="crest-seg-lbl">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {isLoadingTranscript ? (
            <div className="crest-deck-empty">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="crest-subtle">Loading transcript…</span>
            </div>
          ) : completedCourses.length === 0 ? (
            <div className="crest-deck-empty">
              <p className="crest-subtle">
                No completed courses yet. Add courses from the logger or import your RDS3 PDF.
              </p>
            </div>
          ) : filteredTranscript.length === 0 ? (
            <div className="crest-deck-empty">
              <p className="crest-subtle">No courses in this grade tier.</p>
            </div>
          ) : (
            <div className="crest-tx-list">
              <AnimatePresence mode="popLayout" initial={false}>
                {filteredTranscript.map((course) => {
                  const tier = gradeTierClass(course.grade);
                  const shortDept = course.code.split(' ')[0]?.slice(0, 3) || 'NSU';

                  return (
                    <motion.div
                      key={course.code}
                      layout={!prefersReduced}
                      initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={
                        prefersReduced
                          ? { opacity: 0 }
                          : { opacity: 0, x: 18, transition: { duration: 0.14 } }
                      }
                      transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                      className={`crest-tx-row ${tier}`}
                    >
                      <span className="crest-tx-mono">{shortDept}</span>

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className="crest-pill-code crest-tabular">{course.code}</span>
                          <span className="crest-subtle crest-tabular" style={{ fontWeight: 600 }}>
                            {Number(course.credits ?? 3).toFixed(1)} Cr
                          </span>
                        </div>
                        {course.title && (
                          <div className="crest-comp-tile-title" title={course.title}>
                            {course.title}
                          </div>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <select
                          value={course.grade}
                          onChange={(e) => handleGradeChange(course.code, e.target.value)}
                          aria-label={`Transcript grade for ${course.code}`}
                          className="crest-comp-select crest-native"
                          style={{ height: 32, padding: '0 8px' }}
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
                          aria-label={`Remove ${course.code}`}
                          title="Remove course"
                          className="crest-sheet-remove"
                          style={{ width: 32, height: 32 }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}

          <div className="crest-tx-foot">
            <div>
              <div className="crest-subtle">Total Earned</div>
              <div className="crest-big-num crest-tabular" style={{ fontSize: '1.25rem' }}>
                <AnimatedNumber value={earnedCredits} decimals={1} suffix=" Cr" />
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="crest-subtle">Cumulative GPA</div>
              <div
                className="crest-big-num crest-tabular"
                style={{ fontSize: '1.25rem', color: 'var(--c-gold-text)' }}
              >
                <AnimatedNumber value={computedCgpa} decimals={2} />
              </div>
            </div>
          </div>
        </section>
      </div>
    </motion.div>
  );
}
