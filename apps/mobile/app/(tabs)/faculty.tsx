import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Faculty My Sections Screen
 * View assigned sections, expand capacity within room limits,
 * and (for ITN) approve full-seat requests with auto-enrollment.
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  FlatList,
  RefreshControl,
  Alert,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Text, TextInput } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import { facultyApi, formatTimeRange, resolveNsuCredits } from '@/lib/api';
import {
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  ScreenWithoutScroll,
  Card,
  Button,
  Badge,
  Divider,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
} from '@/components/UI';
import {
  BookOpen,
  Users,
  MapPin,
  Clock,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Bell,
  Layers,
} from 'lucide-react-native';
import { FacultySection, SeatRequest } from '@/types/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

const ITN_EMAIL = 'intisar.naheen@northsouth.edu';
const QUICK_STEPS = [1, 2, 5, 10] as const;
const DEFAULT_ROOM_MAX = 55;

export default function FacultyScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const isItn = session?.email?.trim().toLowerCase() === ITN_EMAIL;
  const isChairman = session?.role.startsWith('chair_') === true;
  const isFaculty = session?.role === 'faculty' || isChairman;
  const [expandedSection, setExpandedSection] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'my' | 'department'>('my');
  const [departmentSearch, setDepartmentSearch] = useState('');
  const [departmentPrefix, setDepartmentPrefix] = useState('All');

  const facultySectionsQuery = useQuery({
    queryKey: ['facultySections', session?.email],
    queryFn: facultyApi.getMySections,
    enabled: isFaculty,
    staleTime: 1000 * 60 * 2,
  });
  const {
    data,
    isLoading,
    isRefetching,
    isError,
    refetch,
    error,
  } = facultySectionsQuery;

  const departmentSectionsQuery = useQuery({
    queryKey: ['facultyDepartmentSections', session?.role],
    queryFn: facultyApi.getDepartmentSections,
    enabled: isChairman && viewMode === 'department',
    staleTime: 1000 * 60,
  });

  const seatRequestsQuery = useQuery({
    queryKey: ['facultySeatRequests', 'pending'],
    queryFn: () => facultyApi.listSeatRequests({ status: 'pending' }),
    enabled: isItn && (session?.role === 'faculty' || session?.role === 'chair_ece'),
    staleTime: 1000 * 15,
    refetchInterval: isItn && (session?.role === 'faculty' || session?.role === 'chair_ece') ? 15000 : false,
  });

  const expandMutation = useMutation({
    mutationFn: ({ sectionId, newCapacity }: { sectionId: string; newCapacity: number }) =>
      facultyApi.expandSectionCapacity(sectionId, { newCapacity }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['facultySections'] });
      queryClient.invalidateQueries({ queryKey: ['facultyDepartmentSections'] });
    },
  });

  const decideMutation = useMutation({
    mutationFn: ({ requestId, decision }: { requestId: string; decision: 'approve' | 'reject' }) =>
      facultyApi.decideSeatRequest(requestId, decision),
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['facultySeatRequests'] });
      queryClient.invalidateQueries({ queryKey: ['facultySections'] });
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

  const allDepartmentSections = (departmentSectionsQuery.data?.sections ?? []).filter((section) => {
    const prefix = section.courseCode.trim().toUpperCase().match(/^([A-Z]+)/)?.[1];
    const searchText = [
      section.courseCode,
      section.courseTitle ?? '',
      section.instructor,
      ...(section.meetings ?? []).map((meeting) => meeting.room),
    ].join(' ').toLowerCase();
    return (
      searchText.includes(departmentSearch.trim().toLowerCase()) &&
      (departmentPrefix === 'All' || prefix === departmentPrefix)
    );
  });
  const sections =
    viewMode === 'department' && isChairman
      ? allDepartmentSections
      : data?.sections ?? [];
  const total =
    viewMode === 'department' && isChairman
      ? allDepartmentSections.length
      : data?.total ?? sections.length;

  const handleRefresh = () => {
    if (viewMode === 'department' && isChairman) departmentSectionsQuery.refetch();
    else refetch();
    if (isItn && viewMode === 'my') seatRequestsQuery.refetch();
  };

  const toggleExpand = (sectionId: string) => {
    setExpandedSection((prev) => (prev === sectionId ? null : sectionId));
  };

  const handleExpand = async (section: FacultySection, target: number) => {
    const roomMax = section.maxRoomCapacity ?? DEFAULT_ROOM_MAX;
    if (!Number.isInteger(target)) {
      Alert.alert('Invalid Capacity', 'Target capacity must be a whole number.');
      return;
    }
    if (target < section.enrolled) {
      Alert.alert(
        'Invalid Capacity',
        `Target ${target} is below current enrollment (${section.enrolled}).`
      );
      return;
    }
    if (target > roomMax) {
      Alert.alert(
        'Room Limit Reached',
        `Target ${target} exceeds the room physical limit (${roomMax}) for ${section.courseCode} Sec ${section.sectionNo}.`
      );
      return;
    }
    if (target === section.capacity) {
      Alert.alert('No Change', 'Choose a capacity different from the current value.');
      return;
    }
    try {
      const res = await expandMutation.mutateAsync({ sectionId: section.id, newCapacity: target });
      Alert.alert(
        'Capacity Updated',
        `${section.courseCode} Sec ${section.sectionNo} capacity is now ${res.section.capacity} seats (Room max: ${res.section.maxRoomCapacity ?? roomMax}).`
      );
    } catch (err: any) {
      Alert.alert('Expansion Failed', err?.message ?? 'Could not save the new capacity.');
    }
  };

  const handleDecide = (request: SeatRequest, decision: 'approve' | 'reject') => {
    Alert.alert(
      decision === 'approve' ? 'Approve & Auto-Enroll?' : 'Reject Seat Request?',
      decision === 'approve'
        ? `Approve ${request.studentName} for ${request.courseCode} Sec ${request.sectionNumber}? Capacity expands by 1 seat (within room max) and the student is auto-enrolled immediately.`
        : `Reject ${request.studentName}'s request for ${request.courseCode} Sec ${request.sectionNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: decision === 'approve' ? 'Approve' : 'Reject',
          style: decision === 'approve' ? 'default' : 'destructive',
          onPress: () => decideMutation.mutate({ requestId: request.id, decision }),
        },
      ]
    );
  };

  if (viewMode === 'my' && isLoading) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  if (viewMode === 'my' && isError) {
    return (
      <Screen>
        <EmptyState
          title="Failed to Load Sections"
          subtitle={error instanceof Error ? error.message : 'Unknown error'}
          icon={<AlertCircle size={48} color={c.error} />}
          action={<Button title="Retry" onPress={handleRefresh} />}
        />
      </Screen>
    );
  }

  const pendingRequests = seatRequestsQuery.data?.requests ?? [];
  const decidingId = decideMutation.isPending ? decideMutation.variables?.requestId : null;

  return (
    <ScreenWithoutScroll style={styles.screenContainer}>
      <FlatList
        data={sections}
        renderItem={({ item }) => (
          <FacultySectionCard
            section={item}
            expanded={expandedSection === item.id}
            onToggle={() => toggleExpand(item.id)}
            onExpand={(target) => handleExpand(item, target)}
            expanding={
              expandMutation.isPending && expandMutation.variables?.sectionId === item.id
            }
          />
        )}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            {isChairman && (
              <View style={styles.viewToggle}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: viewMode === 'my' }}
                  style={[styles.viewToggleButton, viewMode === 'my' && styles.viewToggleButtonActive]}
                  onPress={() => setViewMode('my')}
                >
                  <Text style={[styles.viewToggleText, viewMode === 'my' && styles.viewToggleTextActive]}>
                    My Sections
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityState={{ selected: viewMode === 'department' }}
                  style={[styles.viewToggleButton, viewMode === 'department' && styles.viewToggleButtonActive]}
                  onPress={() => setViewMode('department')}
                >
                  <Text style={[styles.viewToggleText, viewMode === 'department' && styles.viewToggleTextActive]}>
                    Department
                  </Text>
                </TouchableOpacity>
              </View>
            )}
            <View style={styles.summaryBar}>
              <Text style={[styles.summaryText, Typography.numeric]}>
                Showing {sections.length} of {total}{' '}
                {viewMode === 'department'
                  ? 'department sections'
                  : `assigned section${total !== 1 ? 's' : ''}`}
              </Text>
              <Button
                variant="ghost"
                size="sm"
                onPress={handleRefresh}
                title="Refresh"
                style={{ width: 'auto' }}
              />
            </View>
            {isChairman && viewMode === 'department' && (
              <View style={styles.allCoursesTools}>
                <Text style={styles.departmentSectionTitle}>
                  Department Oversight — All {departmentSectionsQuery.data?.department.name ?? 'Department'} Sections
                </Text>
                <TextInput
                  value={departmentSearch}
                  onChangeText={setDepartmentSearch}
                  placeholder="Search course, title, faculty, or room"
                  placeholderTextColor={c.textMuted}
                  style={styles.allCoursesSearch}
                  accessibilityLabel="Search department sections"
                />
                <View style={styles.departmentFilters}>
                  {['All', ...(departmentSectionsQuery.data?.department.coursePrefixes ?? [])].map((prefix) => (
                    <TouchableOpacity
                      key={prefix}
                      accessibilityRole="button"
                      accessibilityState={{ selected: departmentPrefix === prefix }}
                      style={[
                        styles.departmentFilter,
                        departmentPrefix === prefix && styles.departmentFilterActive,
                      ]}
                      onPress={() => setDepartmentPrefix(prefix)}
                    >
                      <Text
                        style={[
                          styles.departmentFilterText,
                          departmentPrefix === prefix && styles.departmentFilterTextActive,
                        ]}
                      >
                        {prefix}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}
            {isItn && viewMode === 'my' && (
              <SeatRequestQueue
                requests={pendingRequests}
                loading={seatRequestsQuery.isLoading}
                decidingId={decidingId}
                busy={decideMutation.isPending}
                onDecide={handleDecide}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          viewMode === 'department' && departmentSectionsQuery.isLoading ? (
            <LoadingSpinner />
          ) : viewMode === 'department' && departmentSectionsQuery.isError ? (
            <EmptyState
              title="Failed to Load Department Sections"
              subtitle={departmentSectionsQuery.error instanceof Error
                ? departmentSectionsQuery.error.message
                : 'Could not load department sections.'}
              icon={<AlertCircle size={48} color={c.error} />}
              action={<Button title="Retry" onPress={() => departmentSectionsQuery.refetch()} />}
            />
          ) : (
            <EmptyState
              title={viewMode === 'department' ? 'No Matching Department Sections' : 'No Assigned Sections'}
              subtitle={
                viewMode === 'department'
                  ? 'Try another search or course prefix.'
                  : "You don't have any sections assigned for this term"
              }
              icon={<BookOpen size={48} color={c.textMuted} />}
            />
          )
        }
        refreshControl={
          <RefreshControl
            refreshing={
              (viewMode === 'department' ? departmentSectionsQuery.isRefetching : isRefetching) ||
              (isItn && viewMode === 'my' && seatRequestsQuery.isFetching)
            }
            onRefresh={handleRefresh}
            colors={[c.nsuTeal]}
          />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
      />
    </ScreenWithoutScroll>
  );
}

function SeatRequestQueue({
  requests,
  loading,
  decidingId,
  busy,
  onDecide,
}: {
  requests: SeatRequest[];
  loading: boolean;
  decidingId: string | null;
  busy: boolean;
  onDecide: (request: SeatRequest, decision: 'approve' | 'reject') => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <View style={styles.seatRequestPanel}>
      <View style={styles.seatRequestHeader}>
        <View style={styles.seatRequestTitleRow}>
          <Bell size={16} color={c.warning} />
          <Text style={styles.seatRequestTitle}>Pending Seat Requests</Text>
          {requests.length > 0 && <Badge variant="warning">{requests.length}</Badge>}
        </View>
        <Text style={styles.seatRequestSubtitle}>
          Routed exclusively to Intisar Tahmid Naheen [ITN] • Approve expands capacity +1 and auto-enrolls
        </Text>
      </View>

      {loading ? (
        <Text style={styles.seatRequestEmpty}>Loading pending seat requests...</Text>
      ) : requests.length === 0 ? (
        <Text style={styles.seatRequestEmpty}>No pending seat requests.</Text>
      ) : (
        requests.map((request) => (
          <View key={request.id} style={styles.seatRequestCard}>
            <View style={styles.seatRequestCardTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.seatRequestStudent, Typography.numeric]}>
                  {request.studentName} • {request.studentId}
                </Text>
                <Text style={[styles.seatRequestMeta, Typography.numeric]}>
                  {request.courseCode} Sec {request.sectionNumber} • {request.studentEmail}
                </Text>
              </View>
              <Badge variant="warning">Pending ITN</Badge>
            </View>
            <Text style={styles.seatRequestReason}>Reason: {request.reason}</Text>
            <View style={styles.seatRequestActions}>
              <Button
                title="Approve & Auto-Enroll"
                variant="secondary"
                size="sm"
                loading={decidingId === request.id}
                disabled={busy}
                onPress={() => onDecide(request, 'approve')}
                style={{ flex: 1 }}
              />
              <Button
                title="Reject"
                variant="danger"
                size="sm"
                disabled={busy}
                onPress={() => onDecide(request, 'reject')}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ))
      )}
    </View>
  );
}

function FacultySectionCard({
  section,
  expanded,
  onToggle,
  onExpand,
  expanding,
}: {
  section: FacultySection;
  expanded: boolean;
  onToggle: () => void;
  onExpand: (target: number) => void;
  expanding: boolean;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const availableSeats = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  const meeting = section.meetings?.[0];
  const roomMax = section.maxRoomCapacity ?? DEFAULT_ROOM_MAX;
  const enrollmentPercentage = Math.round(
    (section.enrolled / Math.max(1, section.capacity)) * 100
  );
  const enrollmentColor =
    enrollmentPercentage >= 100
      ? c.error
      : enrollmentPercentage >= 80
        ? c.warning
        : c.success;

  const [targetText, setTargetText] = useState(String(section.capacity));

  useEffect(() => {
    setTargetText(String(section.capacity));
  }, [section.capacity]);

  const target = Number(targetText);
  const isValidTarget =
    Number.isInteger(target) && target >= section.enrolled && target <= roomMax;
  const delta = isValidTarget ? target - section.capacity : 0;

  const applyStep = (step: number) => {
    const current = Number.isFinite(target) ? target : section.capacity;
    const next = Math.max(section.enrolled, Math.min(roomMax, current + step));
    setTargetText(String(next));
  };

  return (
    <Card style={styles.sectionCard}>
      {/* Header */}
      <TouchableOpacity style={styles.sectionHeader} onPress={onToggle} activeOpacity={0.9}>
        <View style={styles.sectionCodeContainer}>
          <Text style={styles.sectionCourseCode}>{section.courseCode}</Text>
          <Text style={styles.sectionNumber}>Sec {section.sectionNo}</Text>
        </View>
        <View style={styles.sectionBadges}>
          <Badge variant="credit">{credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}</Badge>
          <Badge variant={availableSeats > 0 ? 'success' : 'error'} numeric>
            {availableSeats} / {section.capacity}
          </Badge>
          <View style={styles.expandIcon}>
            {expanded ? (
              <ChevronUp size={20} color={c.textMuted} />
            ) : (
              <ChevronDown size={20} color={c.textMuted} />
            )}
          </View>
        </View>
      </TouchableOpacity>

      {/* Course Title */}
      <Text style={styles.sectionTitle}>{section.courseTitle ?? section.courseCode}</Text>

      {/* Basic Info (always visible) */}
      <View style={styles.sectionDetails}>
        {meeting && (
          <>
            <View style={styles.detailRow}>
              <Clock size={14} color={c.textMuted} />
              <Text style={[styles.detailText, Typography.numeric]}>
                {meeting.days.join('/')} {formatTimeRange(meeting.startMinutes, meeting.endMinutes)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <MapPin size={14} color={c.textMuted} />
              <Text style={[styles.detailText, Typography.numeric]}>{meeting.room ?? 'TBA'}</Text>
            </View>
          </>
        )}
        <View style={styles.detailRow}>
          <Users size={14} color={c.textMuted} />
          <Text style={styles.detailText}>
            {section.enrolledStudents ?? section.enrolled} enrolled •{' '}
            {section.waitlistedStudents ?? section.waitlisted} waitlisted
          </Text>
        </View>
        <View style={styles.detailRow}>
          <Layers size={14} color={c.textMuted} />
          <Text style={[styles.detailText, Typography.numeric]}>Room physical max: {roomMax} seats</Text>
        </View>
      </View>
      <View style={styles.enrollmentProgress}>
        <View style={styles.enrollmentProgressLabel}>
          <Text style={styles.detailText}>Enrollment</Text>
          <Text style={[styles.detailText, Typography.numeric]}>
            {section.enrolled} / {section.capacity} ({enrollmentPercentage}%)
          </Text>
        </View>
        <View style={styles.enrollmentProgressTrack}>
          <View
            style={[
              styles.enrollmentProgressFill,
              {
                width: `${Math.min(100, enrollmentPercentage)}%`,
                backgroundColor: enrollmentColor,
              },
            ]}
          />
        </View>
      </View>

      {/* Expanded Content */}
      {expanded && (
        <View style={styles.expandedContent}>
          <Divider />

          <SectionHeader title="Enrollment Details" />

          <View style={styles.infoGrid}>
            <InfoItem label="Capacity" value={section.capacity} />
            <InfoItem label="Enrolled" value={section.enrolledStudents ?? section.enrolled} />
            <InfoItem label="Waitlisted" value={section.waitlistedStudents ?? section.waitlisted} />
            <InfoItem label="Room Max" value={roomMax} />
          </View>

          {/* Room-aware capacity expansion */}
          <View style={styles.capacityPanel}>
            <View style={styles.capacityPanelHeader}>
              <Text style={styles.capacityPanelTitle}>Expand Capacity</Text>
              <Text style={styles.capacityDelta}>
                {Number.isInteger(delta) && delta !== 0
                  ? `${delta > 0 ? '+' : ''}${delta} seats`
                  : 'No change'}
              </Text>
            </View>

            <View style={styles.capacityInputRow}>
              <Text style={styles.capacityLabel}>Custom target</Text>
              <TextInput
                value={targetText}
                onChangeText={setTargetText}
                keyboardType="numeric"
                style={styles.capacityInput}
                placeholder={String(section.capacity)}
                placeholderTextColor={c.textMuted}
              />
              <Text style={styles.capacityHint}>
                min {section.enrolled} • max {roomMax}
              </Text>
            </View>

            <View style={styles.quickStepsRow}>
              {QUICK_STEPS.map((step) => (
                <TouchableOpacity
                  key={step}
                  style={[
                    styles.quickStep,
                    Number.isFinite(target) && target >= roomMax && styles.quickStepDisabled,
                  ]}
                  disabled={Number.isFinite(target) && target >= roomMax}
                  onPress={() => applyStep(step)}
                >
                  <Text style={styles.quickStepText}>+{step}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity
                style={styles.quickStep}
                onPress={() => setTargetText(String(section.capacity))}
              >
                <Text style={styles.quickStepText}>Reset</Text>
              </TouchableOpacity>
            </View>

            {!isValidTarget && (
              <Text style={styles.capacityError}>
                Target must be a whole number between {section.enrolled} (enrolled) and {roomMax} (room max).
              </Text>
            )}

            <Button
              title={
                expanding
                  ? 'Saving...'
                  : `Apply Target (${Number.isFinite(target) ? target : '-'} seats)`
              }
              variant="primary"
              size="sm"
              loading={expanding}
              disabled={expanding || !isValidTarget || target === section.capacity}
              onPress={() => onExpand(target)}
            />
          </View>

          {section.prerequisiteCodes && section.prerequisiteCodes.length > 0 && (
            <View style={styles.prereqSection}>
              <Divider style={{ marginVertical: Spacing.md }} />
              <SectionHeader title="Prerequisites" />
              <View style={styles.prereqList}>
                {section.prerequisiteCodes.map((code, index) => (
                  <Badge key={index} variant="default">
                    {code}
                  </Badge>
                ))}
              </View>
            </View>
          )}

          {section.isArchived && (
            <View style={styles.archivedNotice}>
              <AlertCircle size={14} color={c.warning} />
              <Text style={styles.archivedText}>
                Archived: {section.archivedNote ?? 'This is an archived reference section'}
              </Text>
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

function InfoItem({ label, value }: { label: string; value: number }) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <View style={styles.infoItem}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  screenContainer: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  listHeader: {
    gap: Spacing.sm,
  },
  viewToggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: BorderRadius.md,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
  },
  viewToggleButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.sm,
  },
  viewToggleButtonActive: {
    backgroundColor: c.nsuTeal,
  },
  viewToggleText: {
    ...Typography.captionBold,
    color: c.textSecondary,
  },
  viewToggleTextActive: {
    color: '#ffffff',
  },
  allCoursesTools: {
    gap: Spacing.sm,
  },
  departmentSectionTitle: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  allCoursesSearch: {
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: c.cardBackground,
    color: c.textPrimary,
    ...Typography.body,
  },
  departmentFilters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  departmentFilter: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
  },
  departmentFilterActive: {
    borderColor: c.nsuTeal,
    backgroundColor: c.nsuTeal,
  },
  departmentFilterText: {
    ...Typography.small,
    color: c.textSecondary,
  },
  departmentFilterTextActive: {
    color: '#ffffff',
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.xs,
  },
  summaryText: {
    ...Typography.caption,
    color: c.textSecondary,
    flex: 1,
  },
  listContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 110,
    gap: Spacing.md,
  },
  seatRequestPanel: {
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.xs,
  },
  seatRequestHeader: {
    gap: 4,
  },
  seatRequestTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  seatRequestTitle: {
    ...Typography.bodyBold,
    color: c.textPrimary,
    flex: 1,
  },
  seatRequestSubtitle: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  seatRequestEmpty: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  seatRequestCard: {
    backgroundColor: c.warningBg,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  seatRequestCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  seatRequestStudent: {
    ...Typography.captionBold,
    color: c.textPrimary,
  },
  seatRequestMeta: {
    ...Typography.small,
    color: c.textSecondary,
  },
  seatRequestReason: {
    ...Typography.caption,
    color: c.textPrimary,
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
  },
  seatRequestActions: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  sectionCard: {
    overflow: 'hidden',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionCodeContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
  },
  sectionCourseCode: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  sectionNumber: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  sectionBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  expandIcon: {
    paddingLeft: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.body,
    color: c.textPrimary,
    marginTop: Spacing.xs,
    marginBottom: Spacing.sm,
  },
  sectionDetails: {
    gap: Spacing.xs,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  detailText: {
    ...Typography.caption,
    color: c.textSecondary,
    flex: 1,
  },
  enrollmentProgress: {
    gap: 4,
    marginTop: Spacing.sm,
  },
  enrollmentProgressLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  enrollmentProgressTrack: {
    height: 6,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
    backgroundColor: c.background,
  },
  enrollmentProgressFill: {
    height: '100%',
    borderRadius: BorderRadius.full,
  },
  expandedContent: {
    paddingTop: Spacing.sm,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
  },
  infoItem: {
    flex: 1,
    minWidth: '40%',
    padding: Spacing.md,
    backgroundColor: c.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  infoLabel: {
    ...Typography.small,
    color: c.textSecondary,
    marginBottom: Spacing.xs,
  },
  infoValue: {
    ...Typography.h3,
    ...Typography.numericBold,
    color: c.nsuTeal,
  },
  capacityPanel: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    backgroundColor: c.background,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    gap: Spacing.sm,
  },
  capacityPanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  capacityPanelTitle: {
    ...Typography.captionBold,
    color: c.textPrimary,
  },
  capacityDelta: {
    ...Typography.small,
    fontFamily: 'Inter_600SemiBold',
    color: c.indigo,
    fontWeight: '600',
  },
  capacityInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  capacityLabel: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  capacityInput: {
    width: 72,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    backgroundColor: c.cardBackground,
    color: c.textPrimary,
    fontFamily: 'Inter_600SemiBold',
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    textAlign: 'center',
  },
  capacityHint: {
    ...Typography.small,
    color: c.textSecondary,
    flex: 1,
  },
  quickStepsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  quickStep: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
  },
  quickStepDisabled: {
    opacity: 0.4,
  },
  quickStepText: {
    ...Typography.small,
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
    color: c.textPrimary,
  },
  capacityError: {
    ...Typography.small,
    color: c.error,
  },
  prereqSection: {},
  prereqList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  archivedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: c.warningBg,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.md,
  },
  archivedText: {
    ...Typography.caption,
    color: c.warning,
    flex: 1,
  },
});
