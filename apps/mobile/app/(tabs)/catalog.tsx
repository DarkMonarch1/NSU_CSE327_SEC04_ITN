/**
 * Student Course Radar Tab
 * Server-side paginated catalog with department filters, search, and enrollment
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  FlatList,
  RefreshControl,
  Alert,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import {
  catalogApi,
  studentApi,
  resolveNsuCredits,
  formatTimeRange,
  getDepartmentDisplayName,
} from '@/lib/api';
import {
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  ScreenWithoutScroll,
  Card,
  Button,
  Badge,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
  Modal,
} from '@/components/UI';
import {
  Search,
  Filter,
  BookOpen,
  Users,
  MapPin,
  Clock,
  AlertTriangle,
  CheckCircle2,
  X,
} from 'lucide-react-native';
import { CURRENT_TERM, DEPARTMENT_FILTERS } from '@/constants/api';
import { EnrichedSection } from '@/types/api';
import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';

export default function CatalogScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [stagingSections, setStagingSections] = useState<Set<string>>(new Set());

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Fetch sections with server-side pagination
  const {
    data: sectionsData,
    isLoading,
    isRefetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
    error,
  } = useInfiniteQuery({
    queryKey: ['sections', CURRENT_TERM, selectedDepartment, debouncedSearch],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      catalogApi.getSections({
        term: CURRENT_TERM,
        department: selectedDepartment !== 'All' ? selectedDepartment : undefined,
        search: debouncedSearch || undefined,
        page: pageParam,
        limit: 25,
        includeArchived: selectedDepartment === 'Archived ITN',
      }),
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    staleTime: 1000 * 60 * 2,
  });

  const sections = useMemo(
    () => sectionsData?.pages.flatMap((page) => page.items) ?? [],
    [sectionsData]
  );
  const totalSections = sectionsData?.pages[0]?.total ?? 0;
  const isStudent = session?.role === 'student';

  const handleStageSection = async (section: EnrichedSection) => {
    if (!isStudent || !session?.studentId) {
      Alert.alert(
        'Student Account Required',
        'Please sign in with a student account to enroll in sections.'
      );
      return;
    }

    setStagingSections((prev) => {
      const next = new Set(prev);
      next.add(section.id);
      return next;
    });

    try {
      const receipt = await studentApi.register({
        studentId: session.studentId,
        termCode: CURRENT_TERM,
        sectionIds: [section.id],
      });
      Alert.alert(
        'Enrolled Successfully',
        `${section.courseCode} (Sec ${section.sectionNo})\nReceipt: ${receipt.transactionId}`
      );
      queryClient.invalidateQueries({ queryKey: ['sections'] });
    } catch (err: any) {
      Alert.alert('Enrollment Failed', err?.message ?? 'Failed to enroll. Please try again.');
    } finally {
      setStagingSections((prev) => {
        const next = new Set(prev);
        next.delete(section.id);
        return next;
      });
    }
  };

  return (
    <ScreenWithoutScroll style={styles.screenContainer}>
      {/* Header with Search */}
      <View style={styles.header}>
        <View style={styles.searchContainer}>
          <Search size={18} color={Colors.textMuted} style={styles.searchIcon} />
          <TextInput
            placeholder="Search courses, sections, faculty..."
            placeholderTextColor={Colors.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <X size={18} color={Colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={styles.filterButton}
          onPress={() => setShowFilters(true)}
          accessibilityLabel="Department Filters"
        >
          <Filter size={22} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Department Filter Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterPillsContainer}
        style={styles.filterPillsScroll}
      >
        {DEPARTMENT_FILTERS.map((dept) => (
          <TouchableOpacity
            key={dept}
            style={[
              styles.filterPill,
              selectedDepartment === dept && styles.filterPillActive,
            ]}
            onPress={() => setSelectedDepartment(dept)}
          >
            <Text
              style={[
                Typography.captionBold,
                selectedDepartment === dept
                  ? styles.filterPillTextActive
                  : styles.filterPillText,
              ]}
            >
              {dept}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Results Count */}
      <View style={styles.resultsInfo}>
        <Text style={styles.resultsText}>
          {totalSections} section{totalSections !== 1 ? 's' : ''} found
        </Text>
      </View>

      {error && (
        <AlertBanner
          message={error instanceof Error ? error.message : 'Failed to load sections'}
          variant="error"
          style={{ marginHorizontal: Spacing.md }}
        />
      )}

      {isLoading ? (
        <LoadingSpinner style={{ flex: 1 }} />
      ) : (
        <FlatList
          data={sections}
          renderItem={({ item }) => (
            <SectionCard
              section={item}
              canEnroll={isStudent}
              isStaging={stagingSections.has(item.id)}
              onPress={() => handleStageSection(item)}
            />
          )}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <EmptyState
              title="No Sections Found"
              subtitle={
                debouncedSearch
                  ? `No sections match "${debouncedSearch}" in ${selectedDepartment}`
                  : `No sections available in ${selectedDepartment}`
              }
              icon={<BookOpen size={48} color={Colors.textMuted} />}
            />
          }
          ListFooterComponent={
            hasNextPage ? (
              <View style={styles.loadMoreContainer}>
                {isFetchingNextPage ? (
                  <ActivityIndicator size="small" color={Colors.nsuTeal} />
                ) : (
                  <Button
                    title="Load More"
                    variant="outline"
                    size="sm"
                    onPress={() => fetchNextPage()}
                    style={styles.loadMoreButton}
                  />
                )}
              </View>
            ) : null
          }
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          onEndReachedThreshold={0.4}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching && !isFetchingNextPage}
              onRefresh={() => refetch()}
              colors={[Colors.nsuTeal]}
            />
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Filters Modal */}
      <Modal
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        title="Department Filter"
      >
        <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
          {DEPARTMENT_FILTERS.map((dept) => (
            <TouchableOpacity
              key={dept}
              style={[
                styles.modalOption,
                selectedDepartment === dept && styles.modalOptionActive,
              ]}
              onPress={() => {
                setSelectedDepartment(dept);
                setShowFilters(false);
              }}
            >
              <Text
                style={[
                  Typography.body,
                  selectedDepartment === dept ? styles.modalOptionTextActive : styles.modalOptionText,
                ]}
              >
                {dept}
              </Text>
              {selectedDepartment === dept && (
                <CheckCircle2 size={20} color={Colors.nsuTeal} />
              )}
            </TouchableOpacity>
          ))}
        </ScrollView>
      </Modal>
    </ScreenWithoutScroll>
  );
}

// Section Card Component
function SectionCard({
  section,
  canEnroll,
  isStaging,
  onPress,
}: {
  section: EnrichedSection;
  canEnroll: boolean;
  isStaging: boolean;
  onPress: () => void;
}) {
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const availableSeats = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  const isFull = availableSeats <= 0;
  const meeting = section.meetings?.[0];
  const department = getDepartmentDisplayName(section.department ?? '');
  const missingPrereqs = section.prerequisiteCodes?.length
    ? `Prereq: ${section.prerequisiteCodes.join(', ')}`
    : null;

  return (
    <Card style={styles.sectionCard}>
      {/* Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionCodeContainer}>
          <Text style={styles.sectionCourseCode}>{section.courseCode}</Text>
          <Text style={styles.sectionNumber}>Sec {section.sectionNo}</Text>
        </View>
        <View style={styles.sectionBadges}>
          <Badge variant="credit">{credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}</Badge>
          <Badge variant={isFull ? 'error' : 'success'}>
            {isFull ? 'Full' : `${availableSeats} seats`}
          </Badge>
        </View>
      </View>

      {/* Course Title */}
      <Text style={styles.sectionTitle}>{section.courseTitle ?? section.courseCode}</Text>

      {/* Details */}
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
          <Text style={styles.detailText}>{section.instructor ?? 'TBA'}</Text>
        </View>
        {department.length > 0 && (
          <View style={styles.detailRow}>
            <BookOpen size={14} color={Colors.textMuted} />
            <Text style={styles.detailText}>{department}</Text>
          </View>
        )}
        {missingPrereqs && (
          <View style={styles.detailRow}>
            <AlertTriangle size={14} color={Colors.warning} />
            <Text style={[styles.detailText, { color: Colors.warning }]}>{missingPrereqs}</Text>
          </View>
        )}
      </View>

      {/* Action Button */}
      {canEnroll && (
        <View style={styles.sectionAction}>
          {isStaging ? (
            <Button
              title="Enrolling..."
              variant="secondary"
              disabled
              loading
              size="sm"
            />
          ) : isFull ? (
            <Button
              title="Section Full"
              variant="ghost"
              disabled
              size="sm"
            />
          ) : (
            <Button
              title="Enroll"
              variant="primary"
              size="sm"
              onPress={onPress}
            />
          )}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: Spacing.md,
    height: 44,
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: Colors.textPrimary,
    paddingVertical: 0,
  },
  filterButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterPillsScroll: {
    flexGrow: 0,
    marginBottom: Spacing.sm,
  },
  filterPillsContainer: {
    paddingHorizontal: Spacing.md,
    gap: Spacing.sm,
  },
  filterPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.white,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterPillActive: {
    backgroundColor: Colors.nsuNavy,
    borderColor: Colors.nsuNavy,
  },
  filterPillText: {
    color: Colors.textSecondary,
  },
  filterPillTextActive: {
    color: Colors.white,
  },
  resultsInfo: {
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  resultsText: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  listContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.lg,
    gap: Spacing.md,
  },
  loadMoreContainer: {
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  loadMoreButton: {
    width: 'auto',
    minWidth: 160,
  },
  sectionCard: {
    gap: Spacing.sm,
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
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.body,
    color: Colors.textPrimary,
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
    flex: 1,
  },
  sectionAction: {
    marginTop: Spacing.xs,
  },
  modalOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  modalOptionActive: {
    backgroundColor: Colors.indigoBg,
  },
  modalOptionText: {
    color: Colors.textPrimary,
  },
  modalOptionTextActive: {
    color: Colors.indigo,
    fontWeight: '600',
  },
});
