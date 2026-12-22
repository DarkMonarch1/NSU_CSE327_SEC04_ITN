import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Faculty / Chairman Exceptions Tab
 * Review advising exception cases with Approve / Reject / Call In-Person actions.
 */

import React, { useMemo, useState } from 'react';
import {
  View,
  Alert,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import {
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Badge,
  SectionHeader,
  EmptyState,
  AlertBanner,
} from '@/components/UI';
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  MapPin,
  Clock,
  UserCheck,
  Filter,
} from 'lucide-react-native';

type ExceptionStatus = 'pending' | 'approved' | 'rejected' | 'in_person';
type ExceptionCategory = 'Prereqs' | 'Capacity' | 'Credit Standing';

interface MobileExceptionCase {
  id: string;
  studentName: string;
  studentId: string;
  program: string;
  standing: string;
  cgpa: number;
  creditsCompleted: number;
  courseCode: string;
  courseTitle: string;
  sectionNumber: string;
  category: ExceptionCategory;
  submittedAt: string;
  status: ExceptionStatus;
  statement: string;
}

const INITIAL_CASES: MobileExceptionCase[] = [
  {
    id: 'CASE #EX-2025-0841',
    studentName: 'Rahim Ahmed',
    studentId: '2412159042',
    program: 'B.Sc CSE',
    standing: 'Senior Standing',
    cgpa: 3.64,
    creditsCompleted: 96,
    courseCode: 'CSE 425',
    courseTitle: 'Concepts of Programming Languages',
    sectionNumber: '01',
    category: 'Credit Standing',
    submittedAt: 'Today • 09:14 AM',
    status: 'pending',
    statement:
      'Student is 4 credits short of the 100-credit floor for CSE 425 and is on track to graduate next term. Requests standing exception with advisor approval.',
  },
  {
    id: 'CASE #EX-2025-0842',
    studentName: 'Nusrat Jahan',
    studentId: '2421845103',
    program: 'B.Sc CSE',
    standing: 'Junior Standing',
    cgpa: 3.52,
    creditsCompleted: 78,
    courseCode: 'CSE 327',
    courseTitle: 'Software Engineering',
    sectionNumber: '02',
    category: 'Capacity',
    submittedAt: 'Today • 10:02 AM',
    status: 'pending',
    statement:
      'All sections are full and this is the only offering of CSE 327 that fits the student timetable. Requests capacity exception or room expansion review.',
  },
  {
    id: 'CASE #EX-2025-0843',
    studentName: 'Tahmid Hasan',
    studentId: '2331427091',
    program: 'B.Sc EEE',
    standing: 'Senior Standing',
    cgpa: 3.21,
    creditsCompleted: 101,
    courseCode: 'EEE 342',
    courseTitle: 'Electrical Properties of Materials',
    sectionNumber: '01',
    category: 'Prereqs',
    submittedAt: 'Yesterday • 04:40 PM',
    status: 'pending',
    statement:
      'Student completed the equivalent prerequisite in a prior term with a D grade and asks for a prerequisite waiver to retake the course this term.',
  },
];

const FILTERS: ReadonlyArray<{ value: ExceptionCategory | 'All' | 'In-Person'; label: string }> = [
  { value: 'All', label: 'All' },
  { value: 'Prereqs', label: 'Prereqs' },
  { value: 'Capacity', label: 'Capacity' },
  { value: 'Credit Standing', label: 'Standing' },
  { value: 'In-Person', label: 'In-Person' },
];

function statusVariant(status: ExceptionStatus): 'warning' | 'success' | 'error' | 'info' {
  if (status === 'approved') return 'success';
  if (status === 'rejected') return 'error';
  if (status === 'in_person') return 'info';
  return 'warning';
}

export default function ExceptionsScreen() {
  const { colors: c } = useTheme();
  const styles = useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const isFaculty = session?.role === 'faculty' || session?.role?.startsWith('chair_') === true;
  const [cases, setCases] = useState<MobileExceptionCase[]>(INITIAL_CASES);
  const [filter, setFilter] = useState<ExceptionCategory | 'All' | 'In-Person'>('All');

  const updateStatus = (caseId: string, status: ExceptionStatus) => {
    setCases((prev) =>
      prev.map((item) => (item.id === caseId ? { ...item, status } : item))
    );
    const target = cases.find((item) => item.id === caseId);
    if (!target) return;
    if (status === 'approved') {
      Alert.alert(
        'Exception Approved',
        `${target.studentName} (${target.studentId}) approved for ${target.courseCode} Sec ${target.sectionNumber}.`
      );
    } else if (status === 'rejected') {
      Alert.alert(
        'Exception Rejected',
        `${target.studentName} (${target.studentId}) was rejected for ${target.courseCode} Sec ${target.sectionNumber}.`
      );
    } else if (status === 'in_person') {
      Alert.alert(
        'Called for In-Person Advising',
        `${target.studentName} (${target.studentId}) flagged for in-person advising before a final decision on ${target.courseCode} Sec ${target.sectionNumber}.`
      );
    }
  };

  if (!isFaculty) {
    return (
      <Screen>
        <EmptyState
          title="Faculty Access Only"
          subtitle="Advising exception cases are reviewed by faculty and chairmen."
          icon={<ShieldAlert size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  const pendingCount = cases.filter((item) => item.status === 'pending').length;
  const inPersonCount = cases.filter((item) => item.status === 'in_person').length;
  const approvedCount = cases.filter((item) => item.status === 'approved').length;

  const filteredCases = cases.filter((item) => {
    if (filter === 'All') return true;
    if (filter === 'In-Person') return item.status === 'in_person';
    return item.category === filter;
  });

  return (
    <Screen>
      <Card style={{ marginBottom: Spacing.md }}>
        <SectionHeader
          title="Advising Exception Queue"
          subtitle="Approve, reject, or call students for in-person advising"
          action={<Filter size={20} color={c.nsuTeal} />}
        />
        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{pendingCount}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{inPersonCount}</Text>
            <Text style={styles.statLabel}>In-Person</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{approvedCount}</Text>
            <Text style={styles.statLabel}>Approved</Text>
          </View>
        </View>
        <View style={styles.filterWrap}>
          {FILTERS.map((option) => {
            const active = filter === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => setFilter(option.value)}
                style={[styles.filterPill, active && styles.filterPillActive]}
                accessibilityRole="button"
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      <AlertBanner
        variant="info"
        message="In-Person flags move a case to the advisor desk queue; the student is notified to meet before enrollment is finalized."
        style={{ marginBottom: Spacing.md }}
      />

      {filteredCases.length === 0 ? (
        <EmptyState
          title="No Exception Cases"
          subtitle="No cases match this filter."
          icon={<ShieldAlert size={48} color={c.textMuted} />}
        />
      ) : (
        filteredCases.map((item) => (
          <Card key={item.id} style={styles.caseCard}>
            <View style={styles.caseHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.caseId}>{item.id}</Text>
                <Text style={styles.studentName}>
                  {item.studentName} ({item.studentId})
                </Text>
                <Text style={styles.studentMeta}>
                  {item.program} • {item.standing} • CGPA {item.cgpa.toFixed(2)} •{' '}
                  {item.creditsCompleted} Cr completed
                </Text>
              </View>
              <Badge variant={statusVariant(item.status)}>
                {item.status === 'in_person' ? 'IN-PERSON' : item.status.toUpperCase()}
              </Badge>
            </View>

            <View style={styles.courseBox}>
              <Text style={styles.courseCode}>
                {item.courseCode} Sec {item.sectionNumber} • {item.category}
              </Text>
              <Text style={styles.courseTitle}>{item.courseTitle}</Text>
            </View>

            <Text style={styles.statementLabel}>Student Statement</Text>
            <Text style={styles.statementText}>{item.statement}</Text>

            <View style={styles.metaRow}>
              <Clock size={13} color={c.textMuted} />
              <Text style={styles.metaText}>{item.submittedAt}</Text>
            </View>

            {item.status === 'approved' || item.status === 'rejected' ? (
              <View style={styles.resolvedRow}>
                {item.status === 'approved' ? (
                  <CheckCircle2 size={16} color={c.success} />
                ) : (
                  <XCircle size={16} color={c.error} />
                )}
                <Text
                  style={[
                    styles.resolvedText,
                    { color: item.status === 'approved' ? c.success : c.error },
                  ]}
                >
                  {item.status === 'approved'
                    ? 'Approved & eligible for enrollment'
                    : 'Rejected — student notified'}
                </Text>
              </View>
            ) : (
              <View style={styles.actionColumn}>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.actionButton, { borderColor: c.success + '70', backgroundColor: c.successBg }]}
                    onPress={() => updateStatus(item.id, 'approved')}
                    accessibilityLabel={`Approve ${item.id}`}
                  >
                    <CheckCircle2 size={15} color={c.success} />
                    <Text style={[styles.actionText, { color: c.success }]}>Approve</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, { borderColor: c.error + '70', backgroundColor: c.errorBg }]}
                    onPress={() => updateStatus(item.id, 'rejected')}
                    accessibilityLabel={`Reject ${item.id}`}
                  >
                    <XCircle size={15} color={c.error} />
                    <Text style={[styles.actionText, { color: c.error }]}>Reject</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity
                  style={[styles.actionButton, { borderColor: c.indigo + '70', backgroundColor: c.indigoBg }]}
                  onPress={() => updateStatus(item.id, 'in_person')}
                  accessibilityLabel={`Call ${item.studentName} for in-person advising`}
                >
                  {item.status === 'in_person' ? (
                    <UserCheck size={15} color={c.indigo} />
                  ) : (
                    <MapPin size={15} color={c.indigo} />
                  )}
                  <Text style={[styles.actionText, { color: c.indigo }]}>
                    {item.status === 'in_person'
                      ? 'Queued for In-Person Advising'
                      : 'Call for In-Person'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </Card>
        ))
      )}
    </Screen>
  );
}

const createStyles = (c: ThemeColors) =>
  StyleSheet.create({
    statsRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginBottom: Spacing.sm,
    },
    statBox: {
      flex: 1,
      paddingVertical: Spacing.sm,
      borderRadius: BorderRadius.sm,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.border,
      alignItems: 'center',
    },
    statValue: {
      ...Typography.h3,
      ...Typography.numericBold,
      color: c.textPrimary,
    },
    statLabel: {
      ...Typography.small,
      color: c.textSecondary,
    },
    filterWrap: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
    },
    filterPill: {
      minHeight: 36,
      paddingVertical: 8,
      paddingHorizontal: Spacing.sm,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filterPillActive: {
      backgroundColor: c.nsuNavy,
      borderColor: c.nsuNavy,
    },
    filterText: {
      ...Typography.smallBold,
      color: c.textSecondary,
    },
    filterTextActive: {
      color: '#FFFFFF',
    },
    caseCard: {
      marginBottom: Spacing.md,
    },
    caseHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
    },
    caseId: {
      ...Typography.smallBold,
      color: c.nsuTeal,
      marginBottom: 2,
    },
    studentName: {
      ...Typography.bodyBold,
      color: c.textPrimary,
    },
    studentMeta: {
      ...Typography.small,
      color: c.textSecondary,
      marginTop: 2,
    },
    courseBox: {
      marginTop: Spacing.sm,
      padding: Spacing.sm,
      borderRadius: BorderRadius.sm,
      backgroundColor: c.nsuTeal + '12',
      borderWidth: 1,
      borderColor: c.nsuTeal + '33',
    },
    courseCode: {
      ...Typography.bodyBold,
      ...Typography.numericBold,
      color: c.textPrimary,
    },
    courseTitle: {
      ...Typography.small,
      color: c.textSecondary,
      marginTop: 2,
    },
    statementLabel: {
      ...Typography.smallBold,
      color: c.textSecondary,
      marginTop: Spacing.sm,
      textTransform: 'uppercase',
    },
    statementText: {
      ...Typography.caption,
      color: c.textPrimary,
      marginTop: 2,
    },
    metaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: Spacing.sm,
    },
    metaText: {
      ...Typography.small,
      color: c.textMuted,
    },
    actionColumn: {
      gap: Spacing.sm,
      marginTop: Spacing.md,
    },
    actionRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    actionButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      paddingHorizontal: Spacing.sm,
      borderRadius: BorderRadius.md,
      borderWidth: 1,
    },
    actionText: {
      ...Typography.captionBold,
    },
    resolvedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      marginTop: Spacing.md,
    },
    resolvedText: {
      ...Typography.captionBold,
      flex: 1,
    },
  });
