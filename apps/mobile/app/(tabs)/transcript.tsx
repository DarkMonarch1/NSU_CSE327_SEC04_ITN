import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Completed Courses Transcript Tab
 * Search courses, add/remove completed courses with grades, save transcript
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  ScrollView,
  Alert,
  Platform,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
  Colors,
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
} from 'lucide-react-native';
import { GRADE_OPTIONS } from '@/constants/api';
import { AcademicRecord, ApiCourse, CompletedCourse } from '@/types/api';
import { useQuery, useQueryClient } from '@tanstack/react-query';

export default function TranscriptScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session, refreshSession } = useAuth();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showCourseSearch, setShowCourseSearch] = useState(false);
  const [showGradePicker, setShowGradePicker] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Completed courses & record metadata from server
  const [academicRecord, setAcademicRecord] = useState<AcademicRecord | null>(null);
  const [completedCourses, setCompletedCourses] = useState<CompletedCourse[]>([]);
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);

  const isStudent = session?.role === 'student';

  // Fetch all courses for search (unpaginated GET /api/courses)
  const {
    data: coursesData,
    isLoading: isLoadingCourses,
  } = useQuery({
    queryKey: ['allCourses'],
    queryFn: () => catalogApi.getCourses(),
    staleTime: 1000 * 60 * 10,
  });

  const loadTranscript = useCallback(async () => {
    if (!isStudent) {
      setIsLoadingTranscript(false);
      return;
    }
    setIsLoadingTranscript(true);
    try {
      const record = await studentApi.getCompletedCourses();
      setAcademicRecord(record);
      setCompletedCourses(record.completedCourses ?? []);
    } catch (error) {
      console.error('Failed to load transcript:', error);
    } finally {
      setIsLoadingTranscript(false);
    }
  }, [isStudent]);

  useEffect(() => {
    loadTranscript();
  }, [loadTranscript]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Filter courses based on search
  const filteredCourses = useMemo(() => {
    if (!coursesData) return [];
    const query = debouncedSearch.toLowerCase().trim();
    if (!query) return coursesData.slice(0, 50);
    return coursesData
      .filter(
        (course) =>
          course.code.toLowerCase().includes(query) ||
          course.title.toLowerCase().includes(query)
      )
      .slice(0, 50);
  }, [coursesData, debouncedSearch]);

  // Calculate stats
  const stats = useMemo(() => {
    const earnedCredits = calculateEarnedCredits(completedCourses);
    return {
      earnedCredits,
      cgpa: calculateCgpa(completedCourses),
      standing: calculateStanding(earnedCredits),
    };
  }, [completedCourses]);

  const requiredCredits = academicRecord?.requiredCredits ?? 130;
  const programCode = academicRecord?.programCode ?? session?.programCode;
  const programName =
    academicRecord?.programName ?? (programCode ? getProgramName(programCode) : null);

  const handleAddCourse = (course: ApiCourse) => {
    const exists = completedCourses.some((c) => c.code === course.code);
    if (exists) {
      Alert.alert('Already Added', 'This course is already in your transcript.');
      return;
    }
    const newCourse: CompletedCourse = {
      code: course.code,
      grade: 'A',
      credits: resolveNsuCredits(course.code, course.credits),
    };
    setCompletedCourses((prev) => [...prev, newCourse]);
    setShowCourseSearch(false);
    setSearchQuery('');
  };

  const handleRemoveCourse = (code: string) => {
    setCompletedCourses((prev) => prev.filter((c) => c.code !== code));
  };

  const handleGradeChange = (code: string, grade: string) => {
    setCompletedCourses((prev) => prev.map((c) => (c.code === code ? { ...c, grade } : c)));
    setShowGradePicker(null);
  };

  const handleSaveTranscript = async () => {
    setSaveError(null);
    setIsSaving(true);
    try {
      const updated = await studentApi.saveCompletedCourses(completedCourses);
      setAcademicRecord(updated);
      setCompletedCourses(updated.completedCourses ?? completedCourses);
      await refreshSession();
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
      Alert.alert('Success', 'Transcript saved successfully!');
    } catch (error: any) {
      setSaveError(error.message ?? 'Failed to save transcript. Please try again.');
    } finally {
      setIsSaving(false);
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

  const activeGradeCourse = completedCourses.find((c) => c.code === showGradePicker);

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
            paddingTop: Spacing.md,
            paddingBottom: Spacing.lg,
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

          {/* Program Badge */}
          {(programName || programCode) && (
            <Card style={styles.programCard}>
              <View style={styles.programCardContent}>
                <View style={styles.programBadge}>
                  <GraduationCap size={20} color={c.indigo} />
                  <Text style={styles.programBadgeText}>{programCode ?? 'GEN'}</Text>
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

          <Divider />

          {/* Completed Courses List */}
          <SectionHeader
            title="Completed Courses"
            subtitle={`${completedCourses.length} course${completedCourses.length !== 1 ? 's' : ''} recorded`}
            action={
              <Button
                title="Add Course"
                size="sm"
                leftIcon={<Plus size={16} color={c.white} />}
                onPress={() => setShowCourseSearch(true)}
                style={{ width: 'auto' }}
              />
            }
          />

          {completedCourses.length === 0 ? (
            <EmptyState
              title="No Courses Added"
              subtitle="Search and add completed courses to calculate your CGPA"
              icon={<BookOpen size={48} color={c.textMuted} />}
              action={
                <Button title="Add Course" onPress={() => setShowCourseSearch(true)} />
              }
            />
          ) : (
            <View>
              {completedCourses.map((item) => (
                <CompletedCourseCard
                  key={item.code}
                  course={item}
                  onGradePress={() => setShowGradePicker(item.code)}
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
            onPress={loadTranscript}
            style={{ marginTop: Spacing.sm }}
          />
        </ScrollView>

        <CourseSearchModal
          visible={showCourseSearch}
          onClose={() => {
            setShowCourseSearch(false);
            setSearchQuery('');
          }}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          courses={filteredCourses}
          onSelect={handleAddCourse}
          isLoading={isLoadingCourses}
        />

        <GradePickerModal
          visible={!!showGradePicker}
          onClose={() => setShowGradePicker(null)}
          courseCode={activeGradeCourse?.code ?? ''}
          currentGrade={activeGradeCourse?.grade ?? 'A'}
          onSelect={(grade) => {
            if (showGradePicker) {
              handleGradeChange(showGradePicker, grade);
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
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const gradeColors: Record<string, string> = {
    'A': c.success, 'A-': c.success,
    'B+': c.info, 'B': c.info, 'B-': c.info,
    'C+': c.warning, 'C': c.warning,
    'D': c.error,
    'F': c.error,
    'P': c.nsuTeal,
  };
  const gradeColor = gradeColors[course.grade] ?? c.textSecondary;

  return (
    <Card style={styles.courseCard}>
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

function CourseSearchModal({
  visible,
  onClose,
  searchQuery,
  onSearchChange,
  courses,
  onSelect,
  isLoading,
}: {
  visible: boolean;
  onClose: () => void;
  searchQuery: string;
  onSearchChange: (text: string) => void;
  courses: ApiCourse[];
  onSelect: (course: ApiCourse) => void;
  isLoading: boolean;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <Modal visible={visible} onClose={onClose} title="Add Completed Course">
      <View>
        <Input
          placeholder="Search course code or title (e.g. CSE 215)"
          value={searchQuery}
          onChangeText={onSearchChange}
          autoCapitalize="characters"
        />

        {isLoading ? (
          <LoadingSpinner style={{ marginVertical: Spacing.lg }} />
        ) : courses.length === 0 ? (
          <EmptyState title="No Courses Found" subtitle="Try a different search term" />
        ) : (
          <FlatList
            data={courses}
            style={{ maxHeight: 340 }}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.modalCourseItem}
                onPress={() => onSelect(item)}
              >
                <View style={styles.modalCourseInfo}>
                  <Text style={styles.modalCourseCode}>{item.code}</Text>
                  <Text style={styles.modalCourseTitle}>{item.title}</Text>
                  <Text style={styles.modalCourseMeta}>
                    {item.department} • {resolveNsuCredits(item.code, item.credits)} Cr
                  </Text>
                </View>
                <Plus size={22} color={c.nsuTeal} />
              </TouchableOpacity>
            )}
            keyExtractor={(item) => item.code}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </Modal>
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

// Helper fallback if server programName is absent
function getProgramName(code: string): string {
  const programs: Record<string, string> = {
    'CSE': 'BS in Computer Science & Engineering',
    'EEE': 'BS in Electrical & Electronic Engineering',
    'ECE': 'BS in Electronics & Communication Engineering',
    'BBA': 'Bachelor of Business Administration',
    'ECO': 'BS in Economics',
    'PHR': 'Bachelor of Pharmacy',
    'BBT': 'BS in Biotechnology',
    'MIC': 'BS in Microbiology',
    'ENV': 'BS in Environmental Science',
    'ETM': 'BS in Environmental Management',
    'PBH': 'BS in Public Health',
    'ENG': 'BA in English',
    'LAW': 'LLB in Law',
    'MCJ': 'BA in Media & Communication',
    'ANT': 'BA in Anthropology',
    'SOC': 'BA in Sociology',
    'HGS': 'BA in History & Global Studies',
    'ARCH': 'Bachelor of Architecture',
    'GEN': 'General Undergraduate',
  };
  return programs[code] ?? code;
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  statsContainer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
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
    color: c.textSecondary,
  },
  modalCourseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  modalCourseInfo: { flex: 1, marginRight: Spacing.sm },
  modalCourseCode: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  modalCourseTitle: {
    ...Typography.caption,
    color: c.textSecondary,
    marginTop: 2,
  },
  modalCourseMeta: {
    ...Typography.small,
    color: c.textMuted,
    marginTop: 2,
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
