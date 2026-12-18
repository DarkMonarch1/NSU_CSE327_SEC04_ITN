/**
 * Faculty My Sections Screen
 * View assigned sections with enrollment details
 */

import React, { useState } from 'react';
import {
  View,
  Text,
  FlatList,
  RefreshControl,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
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
} from 'lucide-react-native';
import { FacultySection } from '@/types/api';
import { useQuery } from '@tanstack/react-query';

export default function FacultyScreen() {
  const { session } = useAuth();
  const [expandedSection, setExpandedSection] = useState<string | null>(null);

  const {
    data,
    isLoading,
    isRefetching,
    isError,
    refetch,
    error,
  } = useQuery({
    queryKey: ['facultySections', session?.email],
    queryFn: facultyApi.getMySections,
    enabled: session?.role === 'faculty',
    staleTime: 1000 * 60 * 2,
  });

  const sections = data?.sections ?? [];
  const total = data?.total ?? sections.length;

  const handleRefresh = () => {
    refetch();
  };

  const toggleExpand = (sectionId: string) => {
    setExpandedSection((prev) => (prev === sectionId ? null : sectionId));
  };

  if (isLoading) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  if (isError) {
    return (
      <Screen>
        <EmptyState
          title="Failed to Load Sections"
          subtitle={error instanceof Error ? error.message : 'Unknown error'}
          icon={<AlertCircle size={48} color={Colors.error} />}
          action={<Button title="Retry" onPress={handleRefresh} />}
        />
      </Screen>
    );
  }

  return (
    <ScreenWithoutScroll style={styles.screenContainer}>
      <View style={styles.summaryBar}>
        <Text style={styles.summaryText}>
          Showing {sections.length} of {total} assigned section{total !== 1 ? 's' : ''}
        </Text>
        <Button
          variant="ghost"
          size="sm"
          onPress={handleRefresh}
          title="Refresh"
          style={{ width: 'auto' }}
        />
      </View>

      {sections.length === 0 ? (
        <EmptyState
          title="No Assigned Sections"
          subtitle="You don't have any sections assigned for this term"
          icon={<BookOpen size={48} color={Colors.textMuted} />}
        />
      ) : (
        <FlatList
          data={sections}
          renderItem={({ item }) => (
            <FacultySectionCard
              section={item}
              expanded={expandedSection === item.id}
              onToggle={() => toggleExpand(item.id)}
            />
          )}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={handleRefresh}
              colors={[Colors.nsuTeal]}
            />
          }
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
        />
      )}
    </ScreenWithoutScroll>
  );
}

function FacultySectionCard({
  section,
  expanded,
  onToggle,
}: {
  section: FacultySection;
  expanded: boolean;
  onToggle: () => void;
}) {
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const availableSeats = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  const meeting = section.meetings?.[0];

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
          <Badge variant={availableSeats > 0 ? 'success' : 'error'}>
            {availableSeats} / {section.capacity}
          </Badge>
          <View style={styles.expandIcon}>
            {expanded ? (
              <ChevronUp size={20} color={Colors.textMuted} />
            ) : (
              <ChevronDown size={20} color={Colors.textMuted} />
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
              <Clock size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>
                {meeting.days.join('/')} {formatTimeRange(meeting.startMinutes, meeting.endMinutes)}
              </Text>
            </View>
            <View style={styles.detailRow}>
              <MapPin size={14} color={Colors.textMuted} />
              <Text style={styles.detailText}>{meeting.room ?? 'TBA'}</Text>
            </View>
          </>
        )}
        <View style={styles.detailRow}>
          <Users size={14} color={Colors.textMuted} />
          <Text style={styles.detailText}>
            {section.enrolledStudents ?? section.enrolled} enrolled •{' '}
            {section.waitlistedStudents ?? section.waitlisted} waitlisted
          </Text>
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
            <InfoItem label="Available" value={availableSeats} />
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
              <AlertCircle size={14} color={Colors.warning} />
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
  return (
    <View style={styles.infoItem}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  summaryBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  summaryText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.lg,
    gap: Spacing.md,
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
    color: Colors.textPrimary,
  },
  sectionNumber: {
    ...Typography.caption,
    color: Colors.textSecondary,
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
    color: Colors.textPrimary,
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
    color: Colors.textSecondary,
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
    backgroundColor: Colors.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    alignItems: 'center',
  },
  infoLabel: {
    ...Typography.small,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  infoValue: {
    ...Typography.h3,
    color: Colors.nsuTeal,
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
    backgroundColor: Colors.warningBg,
    borderRadius: BorderRadius.md,
    marginTop: Spacing.md,
  },
  archivedText: {
    ...Typography.caption,
    color: Colors.warning,
    flex: 1,
  },
});
