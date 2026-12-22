import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Faculty / Chairman Seat Requests Tab
 * ITN gets a 1-click approve (auto-enroll) / reject queue for full sections.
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
import { facultyApi } from '@/lib/api';
import {
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Button,
  Badge,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
} from '@/components/UI';
import {
  Inbox,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
  Clock,
} from 'lucide-react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { SeatRequest } from '@/types/api';

const ITN_EMAIL = 'intisar.naheen@northsouth.edu';
type RequestFilter = 'pending' | 'approved' | 'rejected';

const FILTERS: ReadonlyArray<{ value: RequestFilter; label: string }> = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

export default function SeatRequestsScreen() {
  const { colors: c } = useTheme();
  const styles = useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const isItn = session?.email?.trim().toLowerCase() === ITN_EMAIL;
  const isFaculty = session?.role === 'faculty' || session?.role?.startsWith('chair_') === true;
  const [filter, setFilter] = useState<RequestFilter>('pending');

  const {
    data,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ['facultySeatRequests', filter],
    queryFn: () => facultyApi.listSeatRequests({ status: filter }),
    enabled: isFaculty && isItn,
    staleTime: 1000 * 15,
    refetchInterval: isItn && isFaculty ? 15000 : false,
  });

  const decideMutation = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: 'approve' | 'reject' }) =>
      facultyApi.decideSeatRequest(requestId, decision),
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['facultySeatRequests'] });
      queryClient.invalidateQueries({ queryKey: ['facultySections'] });
      queryClient.invalidateQueries({ queryKey: ['facultyDepartmentSections'] });
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      if (variables.decision === 'approve') {
        const suffix = result.receipt?.transactionId
          ? ` Receipt ${result.receipt.transactionId}.`
          : '';
        Alert.alert(
          'Approved & Auto-Enrolled',
          `${result.request.studentName} (${result.request.studentId}) is now enrolled in ${result.request.courseCode} Sec ${result.request.sectionNumber}. Capacity expanded by 1 seat within the room limit.${suffix}`
        );
      } else {
        Alert.alert(
          'Seat Request Rejected',
          `${result.request.studentName} (${result.request.studentId}) was notified for ${result.request.courseCode} Sec ${result.request.sectionNumber}.`
        );
      }
    },
    onError: (err: Error) => {
      Alert.alert('Decision Failed', err.message ?? 'Could not resolve the seat request.');
    },
  });

  const confirmDecision = (request: SeatRequest, decision: 'approve' | 'reject') => {
    Alert.alert(
      decision === 'approve' ? 'Approve & Auto-Enroll?' : 'Reject Seat Request?',
      decision === 'approve'
        ? `Approve ${request.studentName} for ${request.courseCode} Sec ${request.sectionNumber}? This expands capacity by 1 seat (within room limit) and auto-enrolls the student.`
        : `Reject ${request.studentName}'s request for ${request.courseCode} Sec ${request.sectionNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: decision === 'approve' ? 'Approve 1-Click' : 'Reject',
          style: decision === 'approve' ? 'default' : 'destructive',
          onPress: () =>
            decideMutation.mutate({ requestId: request.id, decision }),
        },
      ]
    );
  };

  if (!isFaculty) {
    return (
      <Screen>
        <EmptyState
          title="Faculty Access Only"
          subtitle="Seat requests are reviewed by faculty and department chairmen."
          icon={<Inbox size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  if (!isItn) {
    return (
      <Screen>
        <Card style={{ marginBottom: Spacing.md }}>
          <SectionHeader
            title="Full-Seat Requests"
            subtitle="Routed exclusively to ITN"
            action={<ShieldCheck size={22} color={c.nsuTeal} />}
          />
          <Text style={{ ...Typography.body, color: c.textSecondary }}>
            Full-section seat requests are routed exclusively to{' '}
            <Text style={{ ...Typography.bodyBold, color: c.textPrimary }}>{ITN_EMAIL}</Text>{' '}
            for 1-click approval and auto-enrollment. Chairmen can manage department capacity from
            the My &amp; Dept Courses tab.
          </Text>
        </Card>
        <AlertBanner
          variant="info"
          message="When a request is approved, the backend expands capacity by 1 seat (respecting the room limit) and enrolls the student immediately."
        />
      </Screen>
    );
  }

  const requests = data?.requests ?? [];

  return (
    <Screen>
      <Card style={{ marginBottom: Spacing.md }}>
        <SectionHeader
          title="ITN Seat Request Queue"
          subtitle={`${requests.length} ${filter} request(s) • 1-click approve & auto-enroll`}
          action={
            <TouchableOpacity
              onPress={() => void refetch()}
              style={styles.refreshButton}
              accessibilityLabel="Refresh seat requests"
            >
              <RefreshCw size={16} color={c.nsuTeal} />
            </TouchableOpacity>
          }
        />
        <View style={styles.filterRow}>
          {FILTERS.map((option) => {
            const active = filter === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                onPress={() => setFilter(option.value)}
                style={[styles.filterPill, active && styles.filterPillActive]}
                accessibilityRole="button"
              >
                <Text
                  style={[
                    styles.filterPillText,
                    active && styles.filterPillTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
        <Text style={{ ...Typography.small, color: c.textMuted, marginTop: Spacing.xs }}>
          {isRefetching ? 'Refreshing queue...' : 'Auto-refreshes every 15 seconds while open.'}
        </Text>
      </Card>

      {isLoading && !data ? (
        <LoadingSpinner />
      ) : isError ? (
        <EmptyState
          title="Could Not Load Seat Requests"
          subtitle={error instanceof Error ? error.message : 'Please try again.'}
          icon={<Inbox size={48} color={c.error} />}
          action={<Button title="Retry" onPress={() => void refetch()} />}
        />
      ) : requests.length === 0 ? (
        <EmptyState
          title={`No ${filter} seat requests`}
          subtitle="When a student requests a full section, it appears here for ITN's 1-click decision."
          icon={<Inbox size={48} color={c.textMuted} />}
        />
      ) : (
        requests.map((request) => (
          <Card key={request.id} style={styles.requestCard}>
            <View style={styles.requestHeader}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.studentName}>{request.studentName}</Text>
                <Text style={styles.studentMeta}>
                  ID {request.studentId} • {request.studentEmail}
                </Text>
              </View>
              <Badge
                variant={
                  request.status === 'approved'
                    ? 'success'
                    : request.status === 'rejected'
                    ? 'error'
                    : 'warning'
                }
              >
                {request.status.toUpperCase()}
              </Badge>
            </View>

            <View style={styles.courseBox}>
              <Text style={styles.courseCode}>
                {request.courseCode} • Sec {request.sectionNumber}
              </Text>
              <Text style={styles.courseMeta}>
                {request.facultyName} ({request.facultyEmail})
              </Text>
            </View>

            <Text style={styles.reasonLabel}>Student Reason</Text>
            <Text style={styles.reasonText}>{request.reason}</Text>

            <View style={styles.timeRow}>
              <Clock size={13} color={c.textMuted} />
              <Text style={styles.timeText}>
                Submitted {new Date(request.createdAt).toLocaleString()}
                {request.resolvedAt
                  ? ` • Resolved ${new Date(request.resolvedAt).toLocaleString()}`
                  : ''}
              </Text>
            </View>

            {request.status === 'pending' && (
              <View style={styles.actionsRow}>
                <Button
                  title="Approve & Auto-Enroll"
                  variant="secondary"
                  size="sm"
                  loading={decideMutation.isPending}
                  disabled={decideMutation.isPending}
                  onPress={() => confirmDecision(request, 'approve')}
                  leftIcon={<CheckCircle2 size={15} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Reject"
                  variant="danger"
                  size="sm"
                  disabled={decideMutation.isPending}
                  onPress={() => confirmDecision(request, 'reject')}
                  leftIcon={<XCircle size={15} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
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
    refreshButton: {
      padding: Spacing.xs,
      borderRadius: BorderRadius.sm,
      backgroundColor: c.background,
    },
    filterRow: {
      flexDirection: 'row',
      gap: Spacing.xs,
      marginTop: Spacing.sm,
    },
    filterPill: {
      flex: 1,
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
    filterPillText: {
      ...Typography.captionBold,
      color: c.textSecondary,
    },
    filterPillTextActive: {
      color: '#FFFFFF',
    },
    requestCard: {
      marginBottom: Spacing.md,
    },
    requestHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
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
    courseMeta: {
      ...Typography.small,
      color: c.textSecondary,
      marginTop: 2,
    },
    reasonLabel: {
      ...Typography.smallBold,
      color: c.textSecondary,
      marginTop: Spacing.sm,
      textTransform: 'uppercase',
    },
    reasonText: {
      ...Typography.caption,
      color: c.textPrimary,
      marginTop: 2,
    },
    timeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: Spacing.sm,
    },
    timeText: {
      ...Typography.small,
      color: c.textMuted,
      flex: 1,
    },
    actionsRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginTop: Spacing.md,
    },
  });
