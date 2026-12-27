import React, { useMemo, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Plus, Trash2 } from 'lucide-react-native';
import { Text } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import {
  Card,
  LoadingSpinner,
  Spacing,
  BorderRadius,
} from '@/components/UI';
import {
  studentApi,
  calculateCgpa,
  calculateEarnedCredits,
  calculateStanding,
} from '@/lib/api';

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

const GRADE_OPTIONS = Object.keys(GRADE_POINTS);

interface ManualCourse {
  id: string;
  code: string;
  credits: string;
  grade: string;
}

export default function CgpaCalculatorScreen() {
  const { session } = useAuth();
  const { colors } = useTheme();
  const [mode, setMode] = useState<'saved' | 'manual'>('saved');

  // Manual mode state
  const [manualCourses, setManualCourses] = useState<ManualCourse[]>([
    { id: '1', code: 'CSE327', credits: '3', grade: 'A' },
    { id: '2', code: 'CSE311', credits: '3', grade: 'A-' },
  ]);

  // Saved mode projected grades for current schedule
  const [projectedGrades, setProjectedGrades] = useState<Record<string, string>>({});

  const completedQuery = useQuery({
    queryKey: ['completedCourses', session?.studentId],
    queryFn: () => studentApi.getCompletedCourses(),
    enabled: !!session && session.role === 'student',
  });

  const completedCourses = completedQuery.data?.completedCourses ?? [];
  const currentCgpa = useMemo(() => calculateCgpa(completedCourses), [completedCourses]);
  const earnedCredits = useMemo(() => calculateEarnedCredits(completedCourses), [completedCourses]);
  const standing = useMemo(() => calculateStanding(earnedCredits), [earnedCredits]);

  const enrolledSections: Array<{ id: string; courseCode: string; credits?: number }> = [];

  const projectedSummary = useMemo(() => {
    let totalPoints = currentCgpa * earnedCredits;
    let totalCredits = earnedCredits;
    let semesterPoints = 0;
    let semesterCredits = 0;

    for (const sec of enrolledSections) {
      const grade = projectedGrades[sec.courseCode];
      if (!grade || !(grade in GRADE_POINTS)) continue;
      const cr = sec.credits ?? 3;
      if (cr <= 0) continue;
      totalPoints += GRADE_POINTS[grade] * cr;
      totalCredits += cr;
      semesterPoints += GRADE_POINTS[grade] * cr;
      semesterCredits += cr;
    }

    return {
      projectedCgpa: totalCredits > 0 ? totalPoints / totalCredits : 0,
      semesterGpa: semesterCredits > 0 ? semesterPoints / semesterCredits : 0,
      semesterCredits,
      totalCredits,
    };
  }, [currentCgpa, earnedCredits, enrolledSections, projectedGrades]);

  const manualSummary = useMemo(() => {
    let points = 0;
    let credits = 0;
    for (const item of manualCourses) {
      const cr = parseFloat(item.credits);
      const gp = GRADE_POINTS[item.grade];
      if (!Number.isFinite(cr) || cr <= 0 || gp === undefined) continue;
      points += gp * cr;
      credits += cr;
    }
    return {
      gpa: credits > 0 ? points / credits : 0,
      credits,
    };
  }, [manualCourses]);

  const addManualCourse = () => {
    setManualCourses((prev) => [
      ...prev,
      { id: String(Date.now()), code: '', credits: '3', grade: 'A' },
    ]);
  };

  const removeManualCourse = (id: string) => {
    setManualCourses((prev) => prev.filter((c) => c.id !== id));
  };

  const updateManualCourse = (id: string, patch: Partial<ManualCourse>) => {
    setManualCourses((prev) =>
      prev.map((c) => (c.id === id ? { ...c, ...patch } : c))
    );
  };

  if (completedQuery.isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.headerRow}>
        <Calculator size={22} color={colors.nsuTeal} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          CGPA & Credit Calculator
        </Text>
      </View>

      <View style={[styles.modeSwitch, { backgroundColor: colors.cardBackground, borderColor: colors.border }]}>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            mode === 'saved' && { backgroundColor: colors.nsuTeal },
          ]}
          onPress={() => setMode('saved')}
        >
          <Text
            style={[
              styles.modeBtnText,
              { color: mode === 'saved' ? '#ffffff' : colors.textSecondary },
            ]}
          >
            Saved Mode
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.modeBtn,
            mode === 'manual' && { backgroundColor: colors.nsuTeal },
          ]}
          onPress={() => setMode('manual')}
        >
          <Text
            style={[
              styles.modeBtnText,
              { color: mode === 'manual' ? '#ffffff' : colors.textSecondary },
            ]}
          >
            Manual Mode
          </Text>
        </TouchableOpacity>
      </View>

      {mode === 'saved' ? (
        <>
          <Card style={styles.summaryCard}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Academic Summary
            </Text>
            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: colors.nsuTeal }]}>
                  {currentCgpa.toFixed(2)}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  Current CGPA
                </Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {earnedCredits}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  Earned Credits
                </Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {standing}
                </Text>
                <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                  Standing
                </Text>
              </View>
            </View>
          </Card>

          <Card style={styles.summaryCard}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Project Current Semester
            </Text>
            <Text style={[styles.helperText, { color: colors.textSecondary }]}>
              Select expected grades for your enrolled courses to preview your projected CGPA.
            </Text>

            {enrolledSections.length === 0 ? (
              <Text style={[styles.helperText, { color: colors.textSecondary, marginTop: 8 }]}>
                No enrolled courses found for this term.
              </Text>
            ) : (
              enrolledSections.map((sec) => {
                const selected = projectedGrades[sec.courseCode];
                return (
                  <View
                    key={sec.id}
                    style={[styles.courseRow, { borderColor: colors.border }]}
                  >
                    <View style={styles.courseHeader}>
                      <Text style={[styles.courseCode, { color: colors.textPrimary }]}>
                        {sec.courseCode}
                      </Text>
                      <Text style={[styles.courseCredits, { color: colors.textSecondary }]}>
                        {sec.credits ?? 3} cr
                      </Text>
                    </View>
                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      style={styles.gradeRow}
                    >
                      {GRADE_OPTIONS.map((g) => {
                        const active = selected === g;
                        return (
                          <TouchableOpacity
                            key={g}
                            onPress={() =>
                              setProjectedGrades((prev) => ({
                                ...prev,
                                [sec.courseCode]: g,
                              }))
                            }
                            style={[
                              styles.gradeChip,
                              {
                                borderColor: active ? colors.nsuTeal : colors.border,
                                backgroundColor: active ? colors.nsuTeal : colors.cardBackground,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: 12,
                                fontWeight: '600',
                                color: active ? '#ffffff' : colors.textPrimary,
                              }}
                            >
                              {g}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                );
              })
            )}

            <View style={[styles.projectedFooter, { borderTopColor: colors.border }]}>
              <Text style={[styles.projectedLabel, { color: colors.textSecondary }]}>
                Projected CGPA ({projectedSummary.totalCredits} cr):
              </Text>
              <Text style={[styles.projectedValue, { color: colors.nsuTeal }]}>
                {projectedSummary.projectedCgpa.toFixed(2)}
              </Text>
            </View>
          </Card>
        </>
      ) : (
        <Card style={styles.summaryCard}>
          <View style={styles.manualHeader}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Manual Courses
            </Text>
            <TouchableOpacity
              onPress={addManualCourse}
              style={[styles.addBtn, { backgroundColor: colors.nsuTeal }]}
            >
              <Plus size={16} color="#ffffff" />
              <Text style={styles.addBtnText}>Add Course</Text>
            </TouchableOpacity>
          </View>

          {manualCourses.map((course) => (
            <View
              key={course.id}
              style={[styles.manualRow, { borderColor: colors.border }]}
            >
              <View style={styles.manualInputs}>
                <TextInput
                  value={course.code}
                  onChangeText={(text) =>
                    updateManualCourse(course.id, { code: text.toUpperCase() })
                  }
                  placeholder="Course (e.g. CSE327)"
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    styles.input,
                    styles.codeInput,
                    { color: colors.textPrimary, borderColor: colors.border },
                  ]}
                />
                <TextInput
                  value={course.credits}
                  onChangeText={(text) =>
                    updateManualCourse(course.id, { credits: text })
                  }
                  placeholder="Cr"
                  keyboardType="numeric"
                  placeholderTextColor={colors.textSecondary}
                  style={[
                    styles.input,
                    styles.creditInput,
                    { color: colors.textPrimary, borderColor: colors.border },
                  ]}
                />
                <TouchableOpacity
                  onPress={() => removeManualCourse(course.id)}
                  style={styles.deleteBtn}
                >
                  <Trash2 size={18} color="#ef4444" />
                </TouchableOpacity>
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.gradeRow}
              >
                {GRADE_OPTIONS.map((g) => {
                  const active = course.grade === g;
                  return (
                    <TouchableOpacity
                      key={g}
                      onPress={() => updateManualCourse(course.id, { grade: g })}
                      style={[
                        styles.gradeChip,
                        {
                          borderColor: active ? colors.nsuTeal : colors.border,
                          backgroundColor: active ? colors.nsuTeal : colors.cardBackground,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: '600',
                          color: active ? '#ffffff' : colors.textPrimary,
                        }}
                      >
                        {g}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          ))}

          <View style={[styles.projectedFooter, { borderTopColor: colors.border }]}>
            <Text style={[styles.projectedLabel, { color: colors.textSecondary }]}>
              Calculated GPA ({manualSummary.credits} cr):
            </Text>
            <Text style={[styles.projectedValue, { color: colors.nsuTeal }]}>
              {manualSummary.gpa.toFixed(2)}
            </Text>
          </View>
        </Card>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.md, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.md,
  },
  title: { fontSize: 20, fontWeight: '700' },
  modeSwitch: {
    flexDirection: 'row',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: 4,
    marginBottom: Spacing.md,
  },
  modeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: BorderRadius.sm,
    alignItems: 'center',
  },
  modeBtnText: { fontSize: 14, fontWeight: '600' },
  summaryCard: { marginBottom: Spacing.md, padding: Spacing.md },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 8 },
  helperText: { fontSize: 13, lineHeight: 18 },
  statsGrid: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  statBox: { alignItems: 'center', flex: 1 },
  statValue: { fontSize: 20, fontWeight: '700' },
  statLabel: { fontSize: 12, marginTop: 2 },
  courseRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 10,
  },
  courseHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  courseCode: { fontSize: 14, fontWeight: '700' },
  courseCredits: { fontSize: 13 },
  gradeRow: { flexDirection: 'row', marginTop: 4 },
  gradeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginRight: 6,
  },
  projectedFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    marginTop: 14,
    paddingTop: 12,
  },
  projectedLabel: { fontSize: 14, fontWeight: '600' },
  projectedValue: { fontSize: 20, fontWeight: '700' },
  manualHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  addBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '600' },
  manualRow: {
    borderTopWidth: 1,
    paddingTop: 10,
    marginTop: 10,
  },
  manualInputs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
  },
  codeInput: { flex: 1 },
  creditInput: { width: 56, textAlign: 'center' },
  deleteBtn: { padding: 6 },
});
