/**
 * Student Course Radar Tab
 * Server-side paginated catalog with department filters, search, and enrollment
 */

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { View, Text, FlatList, RefreshControl, Platform, Alert, TouchableOpacity, ScrollView } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { catalogApi, studentApi, resolveNsuCredits, formatTimeRange, getDepartmentDisplayName } from '@/lib/api';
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
  Select,
} from '@/components/UI';
import {
  Search,
  Filter,
  ChevronDown,
  ChevronUp,
  BookOpen,
  Users,
  MapPin,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Plus,
  Loader2,
  X,
} from 'lucide-react-native';
import { DEPARTMENT_FILTERS } from '@/constants/api';
import { EnrichedSection } from '@/types/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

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

  // Fetch sections with pagination
  const {
    data: sectionsData,
    isLoading,
    isFetchingNextPage,
    fetchNextPage,
    hasNextPage,
    refetch,
    error,
  } = useQuery({
    queryKey: ['sections', CURRENT_TERM, selectedDepartment, debouncedSearch],
    queryFn: async () => {
      const response = await catalogApi.getSections({
        term: CURRENT_TERM,
        department: selectedDepartment !== 'All' ? selectedDepartment : undefined,
        search: debouncedSearch || undefined,
        page: 1,
        limit: 25,
        includeArchived: selectedDepartment === 'Archived ITN',
      });
      return response;
    },
    staleTime: 1000 * 60 * 2, // 2 minutes
  });

  // Load more mutation
  const loadMoreMutation = useMutation({
    mutationFn: async (page: number) => {
      return catalogApi.getSections({
        term: CURRENT_TERM,
        department: selectedDepartment !== 'All' ? selectedDepartment : undefined,
        search: debouncedSearch || undefined,
        page,
        limit: 25,
        includeArchived: selectedDepartment === 'Archived ITN',
      });
    },
  });

  const handleLoadMore = () => {
    if (hasNextPage && !isFetchingNextPage && sectionsData) {
      const nextPage = sectionsData.page + 1;
      loadMoreMutation.mutate(nextPage, {
        onSuccess: (newData: PaginatedResponse<EnrichedSection>) => {
          queryClient.setQueryData(['sections', CURRENT_TERM, selectedDepartment, debouncedSearch], (old: PaginatedResponse<EnrichedSection> | undefined) => {
            if (!old) return newData;
            return {
              ...newData,
              items: [...old.items, ...newData.items],
            };
          });
        },
      });
    }
  };

  const handleRefresh = () => {
    refetch();
  };

  const handleStageSection = async (section: EnrichedSection) => {
    const newStaging = new Set(stagingSections);
    newStaging.add(section.id);
    setStagingSections(newStaging);
    
    try {
      await studentApi.register([section]);
      Alert.alert('Success', 'Section enrolled successfully!');
      newStaging.delete(section.id);
      setStagingSections(newStaging);
      queryClient.invalidateQueries({ queryKey: ['sections'] });
    } catch (error: any) {
      newStaging.delete(section.id);
      setStagingSections(newStaging);
      Alert.alert('Error', error.message ?? 'Failed to enroll. Please try again.');
    }
  };

  const renderSection = ({ item }: { item: EnrichedSection }) => (
    <SectionCard
      section={item}
      isStaging={stagingSections.has(item.id)}
      onPress={() => handleStageSection(item)}
    />
  );

  if (isLoading) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  return (
    <Screen>
      {/* Header with Search */}
      <View style={styles.header}>
        <View style={styles.searchContainer}>
          <Search size={20} color={Colors.textMuted} style={styles.searchIcon} />
          <Input
            placeholder="Search courses, sections, faculty..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            autoCapitalize="none"
          />
        </View>
        <TouchableOpacity
          style={styles.filterButton}
          onPress={() => setShowFilters(true)}
        >
          <Filter size={24} color={Colors.textPrimary} />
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
            <Text style={[
              Typography.captionBold,
              selectedDepartment === dept
                ? styles.filterPillTextActive
                : styles.filterPillText,
            ]}>
              {dept}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Results Count */}
      <View style={styles.resultsInfo}>
        <Text style={styles.resultsText}>
          {sectionsData?.total ?? 0} section{sectionsData?.total !== 1 ? 's' : ''} found
        </Text>
      </View>

      {/* Sections List */}
      <FlatList
        data={sectionsData?.items ?? []}
        renderItem={renderSection}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <EmptyState
            title="No Sections Found"
            subtitle={debouncedSearch
              ? `No sections match "${debouncedSearch}" in ${selectedDepartment}`
              : `No sections available in ${selectedDepartment}`}
            icon={<BookOpen size={48} color={Colors.textMuted} />}
          />
        }
        ListFooterComponent={
          hasNextPage ? (
            <View style={styles.loadMoreContainer}>
              {isFetchingNextPage ? (
                <LoadingSpinner size="small" />
              ) : (
                <Button
                  title="Load More"
                  variant="outline"
                  onPress={handleLoadMore}
                  style={styles.loadMoreButton}
                />
              )}
            </View>
          ) : null
        }
        refreshControl={
          <RefreshControl
            refreshing={isLoading}
            onRefresh={handleRefresh}
            colors={[Colors.nsuTeal]}
          />
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      {/* Filters Modal */}
      <Modal
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        title="Filters"
      >
        <View style={styles.modalContent}>
          <Text style={styles.modalSectionTitle}>Department</Text>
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
              <Text style={[
                Typography.body,
                selectedDepartment === dept ? styles.modalOptionTextActive : styles.modalOptionText,
              ]}>
                {dept}
              </Text>
              {selectedDepartment === dept && (
                <CheckCircle2 size={20} color={Colors.nsuTeal} />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </Modal>
    </Screen>
  );
}

const CURRENT_TERM = '271';

// Section Card Component
function SectionCard({ section, isStaging, onPress }: { section: EnrichedSection; isStaging: boolean; onPress: () => void }) {
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const availableSeats = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  const isFull = availableSeats <= 0;
  const meeting = section.meetings?.[0];
  const department = getDepartmentDisplayName(section.department ?? '');
  const missingPrereqs = section.prerequisiteCodes?.length ? 'Prerequisites required' : null;

  return (
    <Card style={styles.sectionCard} onPress={isStaging || isFull ? undefined : onPress}>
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
        <View style={styles.detailRow}>
          <BookOpen size={14} color={Colors.textMuted} />
          <Text style={styles.detailText}>{department}</Text>
        </View>
        {missingPrereqs && (
          <View style={styles.detailRow}>
            <AlertTriangle size={14} color={Colors.warning} />
            <Text style={[styles.detailText, { color: Colors.warning }]}>{missingPrereqs}</Text>
          </View>
        )}
      </View>

      {/* Action Button */}
      <View style={styles.sectionAction}>
        {isStaging ? (
          <Button
            title="Enrolling..."
            variant="secondary"
            disabled
            loading
            size="sm"
            style={{ width: '100%' }}
          />
        ) : isFull ? (
          <Button
            title="Section Full"
            variant="ghost"
            disabled
            size="sm"
            style={{ width: '100%' }}
          />
        ) : (
          <Button
            title="Enroll"
            variant="primary"
            size="sm"
            onPress={onPress}
            style={{ width: '100%' }}
          />
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    marginBottom: Spacing.md,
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
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: Spacing.sm,
    ...Typography.body,
  },
  filterButton: {
    padding: Spacing.sm,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  filterPillsScroll: {
    marginBottom: Spacing.md,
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
    minWidth: 160,
  },
  sectionCard: {
    gap: Spacing.md,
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
  modalContent: {
    gap: Spacing.xs,
  },
  modalSectionTitle: {
    ...Typography.captionBold,
    color: Colors.textSecondary,
    marginBottom: Spacing.sm,
    marginTop: Spacing.md,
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

import { StyleSheet } from 'react-native';