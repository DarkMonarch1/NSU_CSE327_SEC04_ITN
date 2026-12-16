/**
 * Completed Courses Transcript Tab
 * Search courses, add/remove completed courses with grades, save transcript
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, FlatList, ScrollView, Alert, Platform, TouchableOpacity } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { catalogApi, studentApi, calculateEarnedCredits, calculateCgpa, calculateStanding, resolveNsuCredits } from '@/lib/api';
import { Colors, Typography, Spacing, BorderRadius } from '@/components/UI';
import {
  Screen,
  Card,
  Input,
  Button,
  Badge,
  Divider,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  ListItem,
  AlertBanner,
  Modal,
  Header,
} from '@/components/UI';
import {
  Search,
  Plus,
  Trash2,
  Save,
  GraduationCap,
  Award,
  TrendingUp,
  BookOpen,
  ChevronDown,
  ChevronUp,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react-native';
import { GRADE_OPTIONS } from '@/constants/api';
import { ApiCourse, CompletedCourse } from '@/types/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export default function TranscriptScreen() {
  const { session, refreshSession } = useAuth();
  const queryClient = useQueryClient();
  
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedGrade, setSelectedGrade] = useState('A');
  const [showCourseSearch, setShowCourseSearch] = useState(false);
  const [showGradePicker, setShowGradePicker] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  
  // Completed courses from server
  const [completedCourses, setCompletedCourses] = useState<CompletedCourse[]>([]);
  const [isLoadingTranscript, setIsLoadingTranscript] = useState(true);

  // Fetch all courses for search
  const {
    data: coursesData,
    isLoading: isLoadingCourses,
    refetch: refetchCourses,
  } = useQuery({
    queryKey: ['allCourses'],
    queryFn: async () => {
      const allCourses: ApiCourse[] = [];
      let page = 1;
      let hasMore = true;
      while (hasMore) {
        const response = await catalogApi.getCourses(page, 100);
        allCourses.push(...response.items);
        hasMore = page < response.totalPages;
        page++;
      }
      return allCourses;
    },
    staleTime: 1000 * 60 * 10, // 10 minutes
  });

  // Fetch student transcript on mount
  useEffect(() => {
    const loadTranscript = async () => {
      try {
        const transcript = await studentApi.getCompletedCourses();
        setCompletedCourses(transcript);
      } catch (error) {
        console.error('Failed to load transcript:', error);
      } finally {
        setIsLoadingTranscript(false);
      }
    };
    loadTranscript();
  }, []);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Filter courses based on search
  const filteredCourses = useMemo(() => {
    if (!coursesData) return [];
    const query = debouncedSearch.toLowerCase().trim();
    if (!query) return coursesData.slice(0, 50);
    return coursesData.filter(course =>
      course.code.toLowerCase().includes(query) ||
      course.title.toLowerCase().includes(query)
    ).slice(0, 50);
  }, [coursesData, debouncedSearch]);

  // Calculate stats
  const stats = useMemo(() => ({
    earnedCredits: calculateEarnedCredits(completedCourses),
    cgpa: calculateCgpa(completedCourses),
    standing: calculateStanding(calculateEarnedCredits(completedCourses)),
  }), [completedCourses]);

  // Detect program from student ID
  const programCode = session?.programCode;
  const programName = programCode ? getProgramName(programCode) : null;

  const handleAddCourse = (course: ApiCourse) => {
    const exists = completedCourses.some(c => c.code === course.code);
    if (exists) {
      Alert.alert('Already Added', 'This course is already in your transcript.');
      return;
    }
    const newCourse: CompletedCourse = {
      code: course.code,
      grade: selectedGrade,
      credits: resolveNsuCredits(course.code, course.credits),
    };
    setCompletedCourses(prev => [...prev, newCourse]);
    setShowCourseSearch(false);
    setSearchQuery('');
  };

  const handleRemoveCourse = (code: string) => {
    setCompletedCourses(prev => prev.filter(c => c.code !== code));
  };

  const handleGradeChange = (code: string, grade: string) => {
    setCompletedCourses(prev => prev.map(c => c.code === code ? { ...c, grade } : c));
    setShowGradePicker(null);
  };

  const handleSaveTranscript = async () => {
    setSaveError(null);
    try {
      await studentApi.saveCompletedCourses(completedCourses);
      await refreshSession();
      Alert.alert('Success', 'Transcript saved successfully!');
    } catch (error: any) {
      setSaveError(error.message ?? 'Failed to save transcript. Please try again.');
    }
  };

  const renderCompletedCourse = ({ item }: { item: CompletedCourse }) => (
    <CompletedCourseCard
      course={item}
      onGradePress={() => setShowGradePicker(item.code)}
      onRemove={() => handleRemoveCourse(item.code)}
    />
  );

  if (isLoadingTranscript) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: Colors.background }}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.md,
            paddingBottom: Spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <Header title="Transcript" />
          <Divider />

          {/* Stats Cards */}
          <View style={styles.statsContainer}>
            // $FlowFixMe - Lucide icon type mismatch
            <StatCard
              icon={GraduationCap}
              iconColor={Colors.nsuTeal}
              title="Earned Credits"
              value={`${stats.earnedCredits} Cr`}
              subtitle={`${stats.standing}`}
            />
            // $FlowFixMe - Lucide icon type mismatch
            <StatCard
              icon={Award}
              iconColor={Colors.indigo}
              title="NSU CGPA"
              value={stats.cgpa.toFixed(2)}
              subtitle="4.0 Scale"
            />
            // $FlowFixMe - Lucide icon type mismatch
            <StatCard
              icon={TrendingUp}
              iconColor={Colors.warning}
              title="Standing"
              value={stats.standing}
              subtitle={programName ?? 'Program not set'}
            />
          </View>

          {/* Program Badge */}
          {programName && (
            <Card style={styles.programCard}>
              <View style={styles.programCardContent}>
                <View style={styles.programBadge}>
                  <GraduationCap size={20} color={Colors.indigo} />
                  <Text style={styles.programBadgeText}>{programCode}</Text>
                </View>
                <View>
                  <Text style={styles.programName}>{programName}</Text>
                  <Text style={styles.programCredits}>{stats.earnedCredits} / 130 Credits Completed</Text>
                </View>
                <View style={styles.programProgress}>
                  <View style={[
                    styles.progressBar,
                    { width: `${Math.min(100, (stats.earnedCredits / 130) * 100)}%` }
                  ]} />
                </View>
              </View>
            </Card>
          )}

          <Divider />

          {/* Completed Courses List */}
          <SectionHeader title="Completed Courses" subtitle={`${completedCourses.length} course${completedCourses.length !== 1 ? 's' : ''} recorded`} />
          
          {completedCourses.length === 0 ? (
            <EmptyState
              title="No Courses Added"
              subtitle="Search and add completed courses to calculate your CGPA"
              icon={<BookOpen size={48} color={Colors.textMuted} />}
              action={
                <Button title="Add Course" onPress={() => setShowCourseSearch(true)} />
              }
            />
          ) : (
            <FlatList
              data={completedCourses}
              renderItem={renderCompletedCourse}
              keyExtractor={item => item.code}
              ListHeaderComponent={<Divider />}
              showsVerticalScrollIndicator={false}
            />
          )}

          {saveError && (
            <AlertBanner message={saveError} variant="error" style={{ marginTop: Spacing.md }} />
          )}

          <Button
            title="Save Transcript"
            onPress={handleSaveTranscript}
            style={{ marginTop: Spacing.md }}
          />
          <Button
            title="Refresh from Server"
            variant="outline"
            onPress={() => {
              setIsLoadingTranscript(true);
              studentApi.getCompletedCourses().then(courses => {
                setCompletedCourses(courses);
                setIsLoadingTranscript(false);
              }).catch(() => setIsLoadingTranscript(false));
            }}
            style={{ marginTop: Spacing.sm }}
          />
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

// Helper Components

function StatCard({ icon: Icon, iconColor, title, value, subtitle }: {
  icon: React.ComponentType<{ size?: number; color?: string }>;
  iconColor: string;
  title: string;
  value: string;
  subtitle: string;
}) {
  return (
    <Card style={styles.statCard}>
      <View style={styles.statIconContainer}>
        <Icon size={24} color={iconColor} />
      </View>
      <View style={styles.statContent}>
        <Text style={styles.statValue}>{value}</Text>
        <Text style={styles.statTitle}>{title}</Text>
        <Text style={styles.statSubtitle}>{subtitle}</Text>
      </View>
    </Card>
  );
}

function CompletedCourseCard({ course, onGradePress, onRemove }: {
  course: CompletedCourse;
  onGradePress: () => void;
  onRemove: () => void;
}) {
  const gradeColors: Record<string, string> = {
    'A': Colors.success, 'A-': Colors.success,
    'B+': Colors.info, 'B': Colors.info, 'B-': Colors.info,
    'C+': Colors.warning, 'C': Colors.warning,
    'D': Colors.error,
    'F': Colors.error,
    'P': Colors.nsuTeal,
  };
  const gradeColor = gradeColors[course.grade] ?? Colors.textSecondary;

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
          <Trash2 size={20} color={Colors.textMuted} />
        </TouchableOpacity>
      </View>
      
      <View style={styles.courseGradeRow}>
        <TouchableOpacity onPress={onGradePress} style={[
          styles.gradeBadge,
          { backgroundColor: gradeColor + '20', borderColor: gradeColor }
        ]}>
          <Text style={[styles.gradeBadgeText, { color: gradeColor }]}>{course.grade}</Text>
          <ChevronDown size={14} color={gradeColor} />
        </TouchableOpacity>
        <Text style={styles.courseCreditsText}>{course.credits} Credits</Text>
      </View>
    </Card>
  );
}

function CourseSearchModal({ visible, onClose, courses, onSelect, isLoading }: {
  visible: boolean;
  onClose: () => void;
  courses: ApiCourse[];
  onSelect: (course: ApiCourse) => void;
  isLoading: boolean;
}) {
  if (!visible) return null;

  return (
    <Modal visible={visible} onClose={onClose} title="Add Completed Course">
      <View style={styles.modalContent}>
        {isLoading ? (
          <LoadingSpinner style={{ marginVertical: Spacing.lg }} />
        ) : courses.length === 0 ? (
          <EmptyState title="No Courses Found" subtitle="Try a different search term" />
        ) : (
          <FlatList
            data={courses}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.modalCourseItem}
                onPress={() => {
                  onSelect(item);
                  onClose();
                }}
              >
                <View style={styles.modalCourseInfo}>
                  <Text style={styles.modalCourseCode}>{item.code}</Text>
                  <Text style={styles.modalCourseTitle}>{item.title}</Text>
                  <Text style={styles.modalCourseMeta}>
                    {item.department} • {resolveNsuCredits(item.code, item.credits)} Cr
                  </Text>
                </View>
                <Plus size={24} color={Colors.nsuTeal} />
              </TouchableOpacity>
            )}
            keyExtractor={item => item.code}
            showsVerticalScrollIndicator={false}
          />
        )}
      </View>
    </Modal>
  );
}

function GradePickerModal({ visible, onClose, currentGrade, onSelect }: {
  visible: boolean;
  onClose: () => void;
  currentGrade: string;
  onSelect: (grade: string) => void;
}) {
  if (!visible) return null;

  return (
    <Modal visible={visible} onClose={onClose} title="Select Grade">
      <View style={styles.modalContent}>
        {GRADE_OPTIONS.map(grade => (
          <TouchableOpacity
            key={grade}
            style={[
              styles.modalGradeOption,
              currentGrade === grade && styles.modalGradeOptionActive,
            ]}
            onPress={() => {
              onSelect(grade);
              onClose();
            }}
          >
            <Text style={[
              Typography.bodyBold,
              currentGrade === grade ? styles.modalGradeOptionTextActive : styles.modalGradeOptionText,
            ]}>
              {grade}
            </Text>
            {currentGrade === grade && <CheckCircle2 size={20} color={Colors.nsuTeal} />}
          </TouchableOpacity>
        ))}
      </View>
    </Modal>
  );
}

// Helper function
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
  };
  return programs[code] ?? code;
}

const styles = StyleSheet.create({
  statsContainer: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  statCard: {
    flex: 1,
    padding: Spacing.md,
  },
  statIconContainer: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.nsuTeal + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: Spacing.sm,
  },
  statContent: { flex: 1 },
  statValue: {
    ...Typography.h2,
    color: Colors.textPrimary,
  },
  statTitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  statSubtitle: {
    ...Typography.small,
    color: Colors.textMuted,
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
    backgroundColor: Colors.indigoBg,
    borderRadius: BorderRadius.md,
  },
  programBadgeText: {
    ...Typography.bodyBold,
    color: Colors.indigo,
  },
  programName: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
  },
  programCredits: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  programProgress: {
    flex: 1,
    height: 6,
    backgroundColor: Colors.border,
    borderRadius: BorderRadius.full,
    marginLeft: Spacing.md,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: Colors.nsuTeal,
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
    color: Colors.textPrimary,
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
    color: Colors.textSecondary,
  },
  modalContent: {
    maxHeight: '70%',
  },
  modalCourseItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  modalCourseInfo: { flex: 1 },
  modalCourseCode: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
  },
  modalCourseTitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  modalCourseMeta: {
    ...Typography.small,
    color: Colors.textMuted,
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
    backgroundColor: Colors.indigoBg,
  },
  modalGradeOptionText: {
    color: Colors.textPrimary,
  },
  modalGradeOptionTextActive: {
    color: Colors.indigo,
  },
});

import { StyleSheet, KeyboardAvoidingView, SafeAreaView } from 'react-native';