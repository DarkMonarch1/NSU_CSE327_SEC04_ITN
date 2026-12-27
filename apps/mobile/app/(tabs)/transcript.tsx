import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Completed Courses Transcript Tab
 * Unique course-only logger with NSU curriculum categories, add/remove
 * completed courses with grades, and save transcript.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  ScrollView,
  Alert,
  Platform,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  ActivityIndicator,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/hooks/useAuth';
import {
  catalogApi,
  studentApi,
  calculateEarnedCredits,
  calculateCgpa,
  calculateStanding,
  resolveNsuCredits,
} from '@/lib/api';
import {
  COURSE_CATEGORY_DEFINITIONS,
  matchesCourseCategory,
  type CourseCategoryId,
  type CourseCategoryProgram,
} from '@/lib/courseCategories';
import {
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Input,
  Button,
  Badge,
  Divider,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
  Modal,
  Select,
} from '@/components/UI';
import {
  Plus,
  Trash2,
  GraduationCap,
  Award,
  TrendingUp,
  BookOpen,
  ChevronDown,
  CheckCircle2,
  FileText,
  Upload,
} from 'lucide-react-native';
import { GRADE_OPTIONS } from '@/constants/api';
import { AcademicRecord, ApiCourse, CompletedCourse } from '@/types/api';
import { completedCourseColor, courseColorStyle, type CourseColorState } from '@/lib/courseState';
import { useQuery, useQueryClient } from '@tanstack/react-query';

const LOGGER_PAGE_SIZE = 30;

export default function TranscriptScreen() {
  const { colors: c, isDark } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session, refreshSession, updateProfile } = useAuth();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CourseCategoryId>('all');
  const [visibleCount, setVisibleCount] = useState(LOGGER_PAGE_SIZE);
  const [courseGrades, setCourseGrades] = useState<Record<string, string>>({});
  const [gradePickerCourseCode, setGradePickerCourseCode] = useState<string | null>(null);
  const [customCode, setCustomCode] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [customCredits, setCustomCredits] = useState('3');
  const [customGrade, setCustomGrade] = useState<string>('A');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [targetSemestersLeft, setTargetSemestersLeft] = useState(
    session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4
  );
  const [savingTarget, setSavingTarget] = useState(false);

  // Completed courses & record metadata from server
  const [academicRecord, setAcademicRecord] = useState<AcademicRecord | null>(null);
  const [completedCourses, setCompletedCourses] = useState<CompletedCourse[]>([]);
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);
  const [hasLocalEdits, setHasLocalEdits] = useState(false);

  const isStudent = session?.role === 'student';

  // Fetch all unique courses for the course-only logger (GET /api/courses).
  const {
    data: coursesData,
    isLoading: isLoadingCourses,
  } = useQuery({
    queryKey: ['allCourses'],
    queryFn: () => catalogApi.getCourses(),
    staleTime: 1000 * 60 * 10,
  });

  // Fetch the NSU program registry to tailor curriculum categories.
  const { data: nsuPrograms } = useQuery({
    queryKey: ['nsuPrograms'],
    queryFn: () => catalogApi.getNsuPrograms(),
    staleTime: 1000 * 60 * 10,
  });

  // Shared query cache is hydrated by AuthProvider on sign-in, tab focus,
  // app resume and SSE updates, keeping mobile identical to the Web portal.
  const completedRecordQuery = useQuery({
    queryKey: ['completedCourses', session?.studentId],
    queryFn: () => studentApi.getCompletedCourses(),
    enabled: isStudent,
    staleTime: 1000 * 30,
  });
  const remoteRecord = completedRecordQuery.data;

  useEffect(() => {
    if (!isStudent) {
      setIsLoadingTranscript(false);
      return;
    }
    if (!remoteRecord) return;
    if (hasLocalEdits) return;
    setAcademicRecord(remoteRecord);
    setCompletedCourses(remoteRecord.completedCourses ?? []);
    setIsLoadingTranscript(false);
  }, [isStudent, remoteRecord, hasLocalEdits]);

  useEffect(() => {
    if (completedRecordQuery.isError) {
      setIsLoadingTranscript(false);
    }
  }, [completedRecordQuery.isError]);

  useFocusEffect(
    useCallback(() => {
      if (isStudent) {
        void completedRecordQuery.refetch();
      }
    }, [isStudent, completedRecordQuery.refetch])
  );

  useEffect(() => {
    setVisibleCount(LOGGER_PAGE_SIZE);
  }, [selectedCategory, searchQuery]);

  const allCourses = coursesData ?? [];
  const passedCourseCodes = useMemo(
    () =>
      new Set(
        completedCourses
          .filter((course) => !['F', 'I', 'W'].includes(course.grade.trim().toUpperCase()))
          .map((course) => course.code.trim().toUpperCase())
      ),
    [completedCourses]
  );

  // Calculate stats
  const stats = useMemo(() => {
    const earnedCredits = calculateEarnedCredits(completedCourses);
    return {
      earnedCredits,
      cgpa: calculateCgpa(completedCourses),
      standing: calculateStanding(earnedCredits),
    };
  }, [completedCourses]);

  const requiredCredits = academicRecord?.requiredCredits ?? session?.requiredCredits ?? 130;
  const programCode = (session?.programCode ?? academicRecord?.programCode ?? '')
    .trim()
    .toUpperCase();
  const programName =
    session?.programName ??
    academicRecord?.programName ??
    (programCode ? getProgramName(programCode) : null);
  const remainingCredits = Math.max(0, requiredCredits - stats.earnedCredits);
  const maxCredits = session?.maxCredits ?? 14;
  const cappedPacingCredits = remainingCredits > 0
    ? Math.min(
        maxCredits,
        Math.max(9, Math.ceil(remainingCredits / Math.max(1, targetSemestersLeft)))
      )
    : 0;
  const semestersAtCap = Math.ceil(remainingCredits / maxCredits);

  useEffect(() => {
    const savedTarget = session?.targetSemestersLeft ?? session?.defaultSemestersLeft;
    if (savedTarget !== undefined) setTargetSemestersLeft(savedTarget);
  }, [session?.targetSemestersLeft, session?.defaultSemestersLeft]);

  const saveGraduationTarget = async () => {
    if (!session?.studentId) return;
    setSavingTarget(true);
    try {
      await updateProfile(
        session.studentId,
        session.name ?? session.email.split('@')[0],
        targetSemestersLeft
      );
    } catch (error) {
      Alert.alert(
        'Could Not Save Target',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setSavingTarget(false);
    }
  };

  const resolvedProgram = useMemo<CourseCategoryProgram>(() => {
    const code = (programCode ?? '').trim().toUpperCase();
    const matched = nsuPrograms?.find((p) => p.code.toUpperCase() === code);
    if (matched) return matched;

    return {
      code: code || 'NSU',
      name: programName ?? 'Undergraduate Program',
      department: academicRecord?.department ?? (code === 'CSE' ? 'CSE' : ''),
      requiredCredits,
      corePrefixes: code === 'CSE' ? ['CSE', 'MAT', 'PHY'] : [],
      curriculumPrefixes: code === 'CSE' ? ['CSE'] : [],
      curriculumCodes: [],
    };
  }, [
    nsuPrograms,
    programCode,
    programName,
    academicRecord?.department,
    requiredCredits,
  ]);

  const categoryCounts = useMemo(() => {
    const counts = {} as Record<CourseCategoryId, number>;
    for (const definition of COURSE_CATEGORY_DEFINITIONS) {
      counts[definition.id] = allCourses.reduce(
        (total, course) =>
          total +
          (matchesCourseCategory(definition.id, course.code, resolvedProgram) ? 1 : 0),
        0
      );
    }
    return counts;
  }, [allCourses, resolvedProgram]);

  const filteredCourses = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const compactQuery = query.replace(/[-\s]+/g, '');

    return allCourses.filter((course) => {
      if (!matchesCourseCategory(selectedCategory, course.code, resolvedProgram)) {
        return false;
      }
      if (!query) return true;

      const code = course.code.toLowerCase();
      const title = (course.title ?? '').toLowerCase();
      return (
        code.includes(query) ||
        title.includes(query) ||
        code.replace(/[-\s]+/g, '').includes(compactQuery)
      );
    });
  }, [allCourses, selectedCategory, searchQuery, resolvedProgram]);

  const visibleCourses = filteredCourses.slice(0, visibleCount);
  const activeCategory =
    COURSE_CATEGORY_DEFINITIONS.find((definition) => definition.id === selectedCategory) ??
    COURSE_CATEGORY_DEFINITIONS[0];

  const handleAddCourse = (course: ApiCourse) => {
    const exists = completedCourses.some((item) => item.code === course.code);
    if (exists) return;

    const newCourse: CompletedCourse = {
      code: course.code,
      grade: courseGrades[course.code] ?? 'A',
      credits: resolveNsuCredits(course.code, course.credits),
    };

    setHasLocalEdits(true);
    setCompletedCourses((prev) => [...prev, newCourse]);
  };

  const handleAddCustomCourse = () => {
    const code = customCode.trim().toUpperCase().replace(/[-\s]+/g, ' ');
    const credits = Number(customCredits);
    if (!code || !customTitle.trim() || !Number.isFinite(credits) || credits <= 0) {
      Alert.alert('Missing course details', 'Enter a course code, title, and valid credits.');
      return;
    }
    if (completedCourses.some((course) => course.code.trim().toUpperCase() === code)) {
      Alert.alert('Course already recorded', `${code} is already in your transcript.`);
      return;
    }
    setHasLocalEdits(true);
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

  const handleRemoveCourse = (code: string) => {
    setHasLocalEdits(true);
    setCompletedCourses((prev) => prev.filter((item) => item.code !== code));
  };

  const handleGradeChange = (code: string, grade: string) => {
    setHasLocalEdits(true);
    setCompletedCourses((prev) =>
      prev.map((item) => (item.code === code ? { ...item, grade, isWaiver: grade === 'Waiver' } : item))
    );
    setCourseGrades((prev) => ({ ...prev, [code]: grade }));
    setGradePickerCourseCode(null);
  };

  const handleSaveTranscript = async () => {
    setSaveError(null);
    setIsSaving(true);
    try {
      const updated = await studentApi.saveCompletedCourses(completedCourses);
      setAcademicRecord(updated);
      setCompletedCourses(updated.completedCourses ?? completedCourses);
      setHasLocalEdits(false);
      queryClient.setQueryData(['completedCourses', session?.studentId], updated);
      await refreshSession();
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
      Alert.alert('Success', 'Transcript saved successfully!');
    } catch (error: any) {
      setSaveError(error.message ?? 'Failed to save transcript. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRds3Upload = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled) return;

      const fileResponse = await fetch(result.assets[0].uri);
      if (!fileResponse.ok) throw new Error('Could not read the selected PDF.');
      setIsImporting(true);
      const imported = await studentApi.importRds3Pdf(await fileResponse.arrayBuffer());
      setAcademicRecord(imported.record);
      setCompletedCourses(imported.record.completedCourses ?? []);
      setHasLocalEdits(false);
      queryClient.setQueryData(['completedCourses', session?.studentId], imported.record);
      await refreshSession();
      queryClient.invalidateQueries({ queryKey: ['completedCourses'] });
      Alert.alert(
        'RDS3 Import Complete',
        `Imported ${imported.importedCount} grades; added ${imported.addedCourses.length} new courses.`
      );
    } catch (error) {
      Alert.alert(
        'RDS3 Import Failed',
        error instanceof Error ? error.message : 'Could not import the selected PDF.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  if (!isStudent) {
    return (
      <Screen>
        <EmptyState
          title="Student Transcript Only"
          subtitle="Completed courses and CGPA tracking are available when signed in as a student."
          icon={<GraduationCap size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  if (isLoadingTranscript) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  const activeCompletedCourse = completedCourses.find(
    (course) => course.code === gradePickerCourseCode
  );
  const activePickerGrade =
    activeCompletedCourse?.grade ??
    (gradePickerCourseCode ? courseGrades[gradePickerCourseCode] ?? 'A' : 'A');

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={{ flex: 1 }} edges={['left', 'right']}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.lg,
            paddingBottom: 110,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Stats Cards */}
          <View style={styles.statsContainer}>
            <StatCard
              icon={GraduationCap}
              iconColor={c.nsuTeal}
              title="Earned Credits"
              value={`${stats.earnedCredits} Cr`}
              subtitle={stats.standing}
            />
            <StatCard
              icon={Award}
              iconColor={c.indigo}
              title="NSU CGPA"
              value={stats.cgpa.toFixed(2)}
              subtitle="4.0 Scale"
            />
            <StatCard
              icon={TrendingUp}
              iconColor={c.warning}
              title="Standing"
              value={stats.standing}
              subtitle={programCode ?? 'NSU'}
            />
          </View>

          <Card style={styles.pacingCard}>
            <Text style={styles.pacingTitle}>Degree Pacing</Text>
            <Text style={styles.pacingSummary}>
              {stats.cgpa.toFixed(2)} CGPA • {stats.earnedCredits.toFixed(1)} earned /{' '}
              {remainingCredits.toFixed(1)} credits remaining
            </Text>
            <Text style={styles.pacingSummary}>
              Aim for {cappedPacingCredits} credits per semester (cap {maxCredits}); at the cap,
              approximately {semestersAtCap} semester{semestersAtCap === 1 ? '' : 's'} remain.
            </Text>
          </Card>

          <Card style={styles.importCard}>
            <View style={styles.importRow}>
              <View style={styles.importCopy}>
                <FileText size={20} color={c.nsuTeal} />
                <View style={styles.importTextWrap}>
                  <Text style={styles.importTitle}>NSU RDS3 Grade History</Text>
                  <Text style={styles.importSubtitle}>
                    Import a grade-history PDF into your transcript
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={[styles.uploadButton, isImporting && { opacity: 0.65 }]}
                disabled={isImporting}
                onPress={() => void handleRds3Upload()}
                activeOpacity={0.85}
                accessibilityLabel="Upload PDF"
              >
                {isImporting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Upload size={14} color="#FFFFFF" />
                )}
                <Text style={styles.uploadButtonText} numberOfLines={1}>
                  {isImporting ? 'Importing...' : 'Upload PDF'}
                </Text>
              </TouchableOpacity>
            </View>
          </Card>

          {/* Program Badge */}
          {(programName || programCode) && (
            <Card style={styles.programCard}>
              <View style={styles.programCardContent}>
                <View style={styles.programBadge}>
                  <GraduationCap size={20} color={c.indigo} />
                  <Text style={styles.programBadgeText}>{programCode || 'NSU'}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.programName}>{programName ?? 'Undergraduate Program'}</Text>
                  <Text style={styles.programCredits}>
                    {stats.earnedCredits} / {requiredCredits} Credits Completed
                  </Text>
                </View>
              </View>
              <View style={styles.programProgress}>
                <View
                  style={[
                    styles.progressBar,
                    {
                      width: `${Math.min(100, (stats.earnedCredits / Math.max(requiredCredits, 1)) * 100)}%`,
                    },
                  ]}
                />
              </View>
            </Card>
          )}

          {session?.batchCode && session.academicSystem && (
            <Card style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodyBold, color: c.textPrimary }}>
                Batch {session.batchCode} ({session.batchTerm} {Number(session.batchCode.slice(0, 2)) + 2000}) •{' '}
                {session.academicSystemLabel ?? session.academicSystem} • {session.programYears ?? 4}-Year{' '}
                {programCode === 'PHR' ? 'B.Pharm' : programCode === 'ARCH' ? 'B.Arch' : programCode}{' '}
                ({session.standardTotalSemesters} Semesters)
              </Text>
              <Text style={{ ...Typography.caption, color: c.textSecondary, marginTop: Spacing.xs }}>
                Default {session.defaultSemestersLeft} semesters left • about{' '}
                {cappedPacingCredits} Cr/sem (max {maxCredits})
              </Text>
              <Select
                label="Target semesters to graduate"
                value={String(targetSemestersLeft)}
                onChange={(value) => setTargetSemestersLeft(Number(value))}
                options={Array.from({ length: 15 }, (_, index) => {
                  const value = String(index + 1);
                  return { value, label: value };
                })}
              />
              <Button
                title={savingTarget ? 'Saving...' : 'Save Graduation Target'}
                variant="secondary"
                size="sm"
                loading={savingTarget}
                disabled={savingTarget}
                onPress={() => void saveGraduationTarget()}
              />
            </Card>
          )}

          <Divider />

          {/* Unique Course-Only Completed Courses Logger */}
          <SectionHeader
            title="Unique Course Logger"
            subtitle={`${allCourses.length} unique NSU courses • no sections, faculty, rooms, or schedules`}
          />

          <Card style={styles.loggerCard}>
            <Text style={styles.loggerProgramLine}>
              {resolvedProgram.code} &bull;{' '}
              {resolvedProgram.name ?? programName ?? 'Undergraduate Program'}
            </Text>

            <Input
              placeholder="Search unique course code or title (e.g. CSE 327)"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="characters"
            />

            <Card style={{ marginTop: Spacing.sm, marginBottom: Spacing.sm }}>
              <Text style={{ ...Typography.smallBold, color: c.textPrimary, marginBottom: Spacing.sm }}>
                + Add Custom / Waived Course
              </Text>
              <Input label="Course code" value={customCode} onChangeText={setCustomCode} placeholder="CSE 495" autoCapitalize="characters" />
              <Input label="Course title" value={customTitle} onChangeText={setCustomTitle} placeholder="Special Topics in AI" />
              <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Input label="Credits" value={customCredits} onChangeText={setCustomCredits} keyboardType="numeric" placeholder="3" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ ...Typography.caption, color: c.textSecondary, marginBottom: Spacing.xs }}>Grade: {customGrade}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {GRADE_OPTIONS.map((grade) => (
                      <TouchableOpacity key={grade} onPress={() => setCustomGrade(grade)} style={{ paddingHorizontal: 7, paddingVertical: 6, marginRight: 4, borderRadius: BorderRadius.sm, backgroundColor: customGrade === grade ? c.nsuNavy : c.background }}>
                        <Text style={{ ...Typography.caption, color: customGrade === grade ? '#fff' : c.textPrimary }}>{grade}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </View>
              <Button title="Add Custom Course" variant="secondary" size="sm" onPress={handleAddCustomCourse} leftIcon={<Plus size={14} color="#FFFFFF" />} />
            </Card>

            {/* NSU Curriculum Category Tabs */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.categoryRow}
            >
              {COURSE_CATEGORY_DEFINITIONS.map((definition) => {
                const isActive = selectedCategory === definition.id;
                return (
                  <TouchableOpacity
                    key={definition.id}
                    activeOpacity={0.8}
                    onPress={() => setSelectedCategory(definition.id)}
                    style={[
                      styles.categoryPill,
                      {
                        backgroundColor: isActive
                          ? isDark
                            ? c.nsuTeal
                            : c.nsuNavy
                          : c.background,
                        borderColor: isActive
                          ? isDark
                            ? c.nsuTeal
                            : c.nsuNavy
                          : c.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryPillText,
                        { color: isActive ? '#FFFFFF' : c.textSecondary },
                      ]}
                    >
                      {definition.id === 'department-trail' ? `${resolvedProgram.code} Trail` : definition.label}
                    </Text>
                    <Text
                      style={[
                        styles.categoryPillCount,
                        {
                          color: isActive ? '#FFFFFF' : c.textMuted,
                          backgroundColor: isActive
                            ? 'rgba(255,255,255,0.2)'
                            : c.border,
                        },
                      ]}
                    >
                      {categoryCounts[definition.id]}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <Text style={styles.categoryDescription}>
              {activeCategory.description}
            </Text>
            <Text style={styles.loggerShowing}>
              Showing {Math.min(visibleCount, filteredCourses.length)} of{' '}
              {filteredCourses.length} matching unique courses
            </Text>

            {isLoadingCourses ? (
              <LoadingSpinner style={{ marginVertical: Spacing.lg }} />
            ) : filteredCourses.length === 0 ? (
              <EmptyState
                title="No Unique Courses Found"
                subtitle="Try another curriculum category or search term"
                icon={<BookOpen size={40} color={c.textMuted} />}
              />
            ) : (
              <View>
                {visibleCourses.map((course) => {
                  const completed = completedCourses.find(
                    (item) => item.code.trim().toUpperCase() === course.code.trim().toUpperCase()
                  );
                  const missingPrerequisites = (course.prerequisiteCodes ?? []).some(
                    (prerequisite) => !passedCourseCodes.has(prerequisite.trim().toUpperCase())
                  );
                  const belowCreditFloor =
                    course.minCreditsRequired !== undefined &&
                    stats.earnedCredits < course.minCreditsRequired;
                  const courseState: CourseColorState = completed
                    ? completedCourseColor(completed.grade)
                    : missingPrerequisites || belowCreditFloor
                    ? 'prerequisite-locked'
                    : 'new';
                  const logged = Boolean(completed);
                  const credits = resolveNsuCredits(course.code, course.credits);
                  const grade = courseGrades[course.code] ?? 'A';
                  const hasDistinctTitle =
                    (course.title ?? '').trim().toUpperCase() !==
                    course.code.trim().toUpperCase();

                  return (
                    <View
                      key={course.code}
                      style={[styles.loggerRow, courseColorStyle(courseState, isDark)]}
                    >
                      <View style={styles.loggerCourseInfo}>
                        <View style={styles.loggerCodeRow}>
                          <Text style={styles.loggerCourseCode}>{course.code}</Text>
                          <View style={styles.loggerCreditsBadge}>
                            <Text style={styles.loggerCreditsText}>
                              {credits.toFixed(1)} Cr
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.loggerCourseTitle} numberOfLines={1}>
                          {hasDistinctTitle ? course.title : 'NSU course'}
                        </Text>
                      </View>

                      {logged ? (
                        <View style={styles.loggedBadge}>
                          <CheckCircle2 size={14} color={c.success} />
                          <Text style={styles.loggedBadgeText}>Logged</Text>
                        </View>
                      ) : (
                        <View style={styles.loggerActions}>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => setGradePickerCourseCode(course.code)}
                            style={styles.gradeSelectButton}
                            accessibilityLabel={`Grade for ${course.code}`}
                          >
                            <Text style={styles.gradeSelectText}>{grade}</Text>
                            <ChevronDown size={14} color={c.textSecondary} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            activeOpacity={0.8}
                            onPress={() => handleAddCourse(course)}
                            style={styles.addCourseButton}
                          >
                            <Plus size={15} color="#FFFFFF" />
                            <Text style={styles.addCourseButtonText}>Add</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })}

                {visibleCount < filteredCourses.length && (
                  <TouchableOpacity
                    activeOpacity={0.8}
                    onPress={() => setVisibleCount((count) => count + LOGGER_PAGE_SIZE)}
                    style={styles.showMoreButton}
                  >
                    <Text style={styles.showMoreText}>
                      Show more ({filteredCourses.length - visibleCount} remaining)
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </Card>

          <Divider />

          {/* Completed Courses List */}
          <SectionHeader
            title="Your Transcript"
            subtitle={`${completedCourses.length} course${completedCourses.length !== 1 ? 's' : ''} recorded`}
          />

          {completedCourses.length === 0 ? (
            <EmptyState
              title="No Courses Added"
              subtitle="Choose a unique course above, pick a grade, and tap Add to calculate your CGPA"
              icon={<BookOpen size={48} color={c.textMuted} />}
            />
          ) : (
            <View>
              {completedCourses.map((item) => (
                <CompletedCourseCard
                  key={item.code}
                  course={item}
                  onGradePress={() => setGradePickerCourseCode(item.code)}
                  onRemove={() => handleRemoveCourse(item.code)}
                />
              ))}
            </View>
          )}

          {saveError && (
            <AlertBanner message={saveError} variant="error" style={{ marginTop: Spacing.md }} />
          )}

          <Button
            title="Save Transcript"
            onPress={handleSaveTranscript}
            loading={isSaving}
            style={{ marginTop: Spacing.md }}
          />
          <Button
            title="Refresh from Server"
            variant="outline"
            onPress={() => {
              setHasLocalEdits(false);
              void completedRecordQuery.refetch();
            }}
            style={{ marginTop: Spacing.sm }}
          />
        </ScrollView>

        <GradePickerModal
          visible={!!gradePickerCourseCode}
          onClose={() => setGradePickerCourseCode(null)}
          courseCode={gradePickerCourseCode ?? ''}
          currentGrade={activePickerGrade}
          onSelect={(grade) => {
            if (gradePickerCourseCode) {
              handleGradeChange(gradePickerCourseCode, grade);
            }
          }}
        />
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

// Helper Components

function StatCard({
  icon: Icon,
  iconColor,
  title,
  value,
  subtitle,
}: {
  icon: React.ComponentType<any>;
  iconColor: string;
  title: string;
  value: string;
  subtitle: string;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <Card style={styles.statCard}>
      <View style={styles.statIconContainer}>
        <Icon size={22} color={iconColor} />
      </View>
      <View style={styles.statContent}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statTitle}>{title}</Text>
        <Text style={styles.statSubtitle} numberOfLines={1}>{subtitle}</Text>
      </View>
    </Card>
  );
}

function CompletedCourseCard({
  course,
  onGradePress,
  onRemove,
}: {
  course: CompletedCourse;
  onGradePress: () => void;
  onRemove: () => void;
}) {
  const { colors: c, isDark } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const gradeColors: Record<string, string> = {
    'A': c.success, 'A-': c.success,
    'B+': c.info, 'B': c.info, 'B-': c.info,
    'C+': c.warning, 'C': c.warning, 'C-': c.warning,
    'D+': c.error, 'D': c.error,
    'F': c.error,
  };
  const gradeColor = gradeColors[course.grade] ?? c.textSecondary;

  return (
    <Card style={[styles.courseCard, courseColorStyle(completedCourseColor(course.grade), isDark)]}>
      <View style={styles.courseHeader}>
        <View style={styles.courseCodeContainer}>
          <Text style={styles.courseCode}>{course.code}</Text>
          <Badge variant="credit" style={styles.courseCreditBadge}>
            {course.credits % 1 === 0 ? `${course.credits}.0 Cr` : `${course.credits} Cr`}
          </Badge>
        </View>
        <TouchableOpacity onPress={onRemove} style={styles.removeButton}>
          <Trash2 size={20} color={c.textMuted} />
        </TouchableOpacity>
      </View>
      {course.title ? <Text style={[Typography.caption, { color: c.textSecondary, marginBottom: Spacing.sm }]}>{course.title}</Text> : null}

      <View style={styles.courseGradeRow}>
        <TouchableOpacity
          onPress={onGradePress}
          style={[
            styles.gradeBadge,
            { backgroundColor: gradeColor + '20', borderColor: gradeColor },
          ]}
        >
          <Text style={[styles.gradeBadgeText, { color: gradeColor }]}>{course.grade}</Text>
          <ChevronDown size={14} color={gradeColor} />
        </TouchableOpacity>
        <Text style={styles.courseCreditsText}>{course.credits} Credits</Text>
      </View>
    </Card>
  );
}

function GradePickerModal({
  visible,
  onClose,
  courseCode,
  currentGrade,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  courseCode: string;
  currentGrade: string;
  onSelect: (grade: string) => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <Modal visible={visible} onClose={onClose} title={courseCode ? `Grade for ${courseCode}` : 'Select Grade'}>
      <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
        {GRADE_OPTIONS.map((grade) => (
          <TouchableOpacity
            key={grade}
            style={[
              styles.modalGradeOption,
              currentGrade === grade && styles.modalGradeOptionActive,
            ]}
            onPress={() => onSelect(grade)}
          >
            <Text
              style={[
                Typography.bodyBold,
                currentGrade === grade ? styles.modalGradeOptionTextActive : styles.modalGradeOptionText,
              ]}
            >
              {grade}
            </Text>
            {currentGrade === grade && <CheckCircle2 size={20} color={c.nsuTeal} />}
          </TouchableOpacity>
        ))}
      </ScrollView>
    </Modal>
  );
}

// Official NSU program names keyed by registry code (never a generic GEN fallback).
function getProgramName(code: string): string {
  const programs: Record<string, string> = {
    'BBA': 'Bachelor of Business Administration (BBA)',
    'BBAF': 'Bachelor of Business Administration in Finance & Accounting (BBAF)',
    'ECO': 'BS in Economics (ECO)',
    'CSE': 'B.Sc. in Computer Science & Engineering (CSE)',
    'EEE': 'BS in Electrical & Electronic Engineering (EEE)',
    'ARCH': 'Bachelor of Architecture (ARCH)',
    'CEE': 'B.Sc. in Civil & Environmental Engineering (CEE)',
    'PHARM': 'Bachelor of Pharmacy (PHARM)',
    'PHR': 'Bachelor of Pharmacy (PHARM)',
    'BBT': 'BS in Biotechnology (BBT)',
    'MIC': 'BS in Microbiology (MIC)',
    'ESM': 'BS in Environmental Science & Management (ESM)',
    'ENG': 'BA in English (ENG)',
    'LAW': 'LL.B (Hons) (LAW)',
    'MCJ': 'BA in Media & Communication (MCJ)',
  };
  return programs[code] ?? code;
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  statsContainer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  importCard: {
    marginBottom: Spacing.md,
  },
  importRow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: Spacing.sm,
  },
  importCopy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minWidth: 0,
  },
  importTextWrap: {
    flex: 1,
    minWidth: 0,
  },
  uploadButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: c.nsuTeal,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  uploadButtonText: {
    ...Typography.captionBold,
    color: '#FFFFFF',
    fontSize: 12,
  },
  importTitle: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  importSubtitle: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  statCard: {
    flex: 1,
    padding: Spacing.sm,
  },
  statIconContainer: {
    width: 36,
    height: 36,
    borderRadius: BorderRadius.md,
    backgroundColor: c.nsuTeal + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.xs,
  },
  statContent: { flex: 1 },
  statValue: {
    ...Typography.h3,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  statTitle: {
    ...Typography.smallBold,
    color: c.textSecondary,
  },
  statSubtitle: {
    ...Typography.small,
    color: c.textMuted,
  },
  pacingCard: {
    marginBottom: Spacing.md,
    gap: Spacing.xs,
  },
  pacingTitle: {
    ...Typography.captionBold,
    color: c.textPrimary,
  },
  pacingSummary: {
    ...Typography.small,
    color: c.textSecondary,
  },
  programCard: {
    marginBottom: Spacing.md,
  },
  programCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  programBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: c.indigoBg,
    borderRadius: BorderRadius.md,
  },
  programBadgeText: {
    ...Typography.bodyBold,
    color: c.indigo,
  },
  programName: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  programCredits: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  programProgress: {
    height: 6,
    backgroundColor: c.border,
    borderRadius: BorderRadius.full,
    marginTop: Spacing.md,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: c.nsuTeal,
    borderRadius: BorderRadius.full,
  },
  loggerCard: {
    marginBottom: Spacing.md,
  },
  loggerProgramLine: {
    ...Typography.smallBold,
    color: c.textSecondary,
    marginBottom: Spacing.sm,
  },
  categoryRow: {
    flexDirection: 'row',
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingRight: Spacing.md,
  },
  categoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm + 2,
    paddingVertical: 8,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  categoryPillText: {
    ...Typography.smallBold,
    lineHeight: 18,
  },
  categoryPillCount: {
    ...Typography.small,
    fontSize: 10,
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  categoryDescription: {
    ...Typography.small,
    color: c.textMuted,
    marginTop: Spacing.xs,
  },
  loggerShowing: {
    ...Typography.small,
    color: c.textSecondary,
    marginTop: 2,
    marginBottom: Spacing.sm,
  },
  loggerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm + 2,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  loggerCourseInfo: {
    flex: 1,
    minWidth: 0,
  },
  loggerCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  loggerCourseCode: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
    fontSize: 14,
  },
  loggerCreditsBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.indigoBg,
  },
  loggerCreditsText: {
    ...Typography.small,
    ...Typography.numericBold,
    fontSize: 10,
    fontWeight: '600',
    color: c.indigo,
  },
  loggerCourseTitle: {
    ...Typography.small,
    color: c.textSecondary,
    marginTop: 2,
  },
  loggerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  gradeSelectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.background,
  },
  gradeSelectText: {
    ...Typography.smallBold,
    color: c.textPrimary,
  },
  addCourseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.nsuNavy,
  },
  addCourseButtonText: {
    ...Typography.smallBold,
    color: '#FFFFFF',
  },
  loggedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs + 1,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.successBg,
    borderWidth: 1,
    borderColor: c.success,
  },
  loggedBadgeText: {
    ...Typography.smallBold,
    color: c.success,
  },
  showMoreButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.sm,
    marginTop: Spacing.xs,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
  },
  showMoreText: {
    ...Typography.smallBold,
    color: c.nsuTeal,
  },
  courseCard: {
    marginBottom: Spacing.sm,
  },
  courseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  courseCodeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  courseCode: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  courseCreditBadge: {
    minWidth: 56,
  },
  removeButton: {
    padding: Spacing.xs,
  },
  courseGradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  gradeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  gradeBadgeText: {
    ...Typography.bodyBold,
  },
  courseCreditsText: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  modalGradeOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  modalGradeOptionActive: {
    backgroundColor: c.indigoBg,
  },
  modalGradeOptionText: {
    color: c.textPrimary,
  },
  modalGradeOptionTextActive: {
    color: c.indigo,
  },
});
