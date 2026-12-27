/**
 * Interactive Schedule Builder for the mobile app.
 *
 * - Full 7-day (Sun-Sat) routine with ST / MW / RA slot groups
 * - Tap any empty slot to browse open sections in that exact day/time
 * - Search all open Term 271 sections
 * - Live clash validation and credit-cap enforcement
 * - Confirm & Enroll via POST /api/registration
 * - Drop enrolled sections via DELETE /api/registration/:sectionId
 *
 * The staged selection is stored in the shared central draft plan
 * (`/api/student/draft-plan`) so Web and Mobile stay in sync.
 */

import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Text } from '@/components/Primitives';
import {
  AlertBanner,
  Badge,
  BorderRadius,
  Button,
  Card,
  Input,
  LoadingSpinner,
  Modal,
  SectionHeader,
  Spacing,
  Typography,
} from '@/components/UI';
import { useAuth } from '@/hooks/useAuth';
import { useTheme, type ThemeColors } from '@/hooks/useTheme';
import {
  catalogApi,
  formatTimeRange,
  isZeroCreditLab,
  resolveNsuCredits,
  studentApi,
} from '@/lib/api';
import { CURRENT_TERM } from '@/constants/api';
import { formatNsuDays, nsuDayCodes } from '@/lib/schedule';
import { addMobileNotification } from '@/lib/notifications';
import type {
  EnrichedSection,
  StudentDraftPlanResponse,
} from '@/types/api';
import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Clock,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react-native';

interface TimeSlot {
  label: string;
  start: number;
  end: number;
}

interface DayDef {
  label: string;
  code: string;
  full: string;
}

const DAYS: DayDef[] = [
  { label: 'Sun', code: 'S', full: 'Sunday' },
  { label: 'Mon', code: 'M', full: 'Monday' },
  { label: 'Tue', code: 'T', full: 'Tuesday' },
  { label: 'Wed', code: 'W', full: 'Wednesday' },
  { label: 'Thu', code: 'R', full: 'Thursday' },
  { label: 'Fri', code: 'F', full: 'Friday' },
  { label: 'Sat', code: 'A', full: 'Saturday' },
];

const DAY_LABELS: Record<string, string> = {
  S: 'Sun',
  M: 'Mon',
  T: 'Tue',
  W: 'Wed',
  R: 'Thu',
  F: 'Fri',
  A: 'Sat',
};

const TIME_SLOTS: TimeSlot[] = [
  { label: '08:00 - 09:30', start: 480, end: 570 },
  { label: '09:40 - 11:10', start: 580, end: 670 },
  { label: '11:20 - 12:50', start: 680, end: 770 },
  { label: '13:00 - 14:30', start: 780, end: 870 },
  { label: '14:40 - 16:10', start: 880, end: 970 },
  { label: '16:20 - 17:50', start: 980, end: 1070 },
];

type PickerState =
  | { mode: 'slot'; day: DayDef; slot: TimeSlot }
  | { mode: 'search' }
  | null;

interface SectionClash {
  key: string;
  message: string;
}

const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L', 'CSE 215': 'CSE 215L', 'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L', 'CSE 311': 'CSE 311L', 'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L', 'PHY 108': 'PHY 108L', 'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L', 'EEE 141': 'EEE 141L', 'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L', 'EEE 311': 'EEE 311L', 'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L',
};

function getTheoryLabPartner(courseCode: string): string | null {
  const normalized = courseCode.trim().toUpperCase();
  if (THEORY_LAB_PAIRS[normalized]) return THEORY_LAB_PAIRS[normalized];
  const theory = Object.keys(THEORY_LAB_PAIRS).find(
    (key) => THEORY_LAB_PAIRS[key] === normalized
  );
  return theory ?? null;
}

function slotGroupLabel(meetingDays: string | readonly string[]): string {
  const codes = nsuDayCodes(meetingDays);
  if (codes.size === 2 && codes.has('S') && codes.has('T')) return 'ST';
  if (codes.size === 2 && codes.has('M') && codes.has('W')) return 'MW';
  if (codes.size === 2 && codes.has('R') && codes.has('A')) return 'RA';
  return formatNsuDays(meetingDays);
}

function matchesSlot(
  section: EnrichedSection,
  dayCode: string,
  slot: TimeSlot
): boolean {
  return (section.meetings ?? []).some(
    (meeting) =>
      nsuDayCodes(meeting.days).has(dayCode) &&
      meeting.startMinutes === slot.start &&
      meeting.endMinutes === slot.end
  );
}

function detectClashes(sections: EnrichedSection[]): SectionClash[] {
  const clashes: SectionClash[] = [];
  for (let i = 0; i < sections.length; i += 1) {
    for (let j = i + 1; j < sections.length; j += 1) {
      const a = sections[i];
      const b = sections[j];
      if (a.id === b.id) continue;
      for (const ma of a.meetings ?? []) {
        const daysA = nsuDayCodes(ma.days);
        for (const mb of b.meetings ?? []) {
          const daysB = nsuDayCodes(mb.days);
          const sharedDays = [...daysA].filter((code) => daysB.has(code));
          if (sharedDays.length === 0) continue;
          const overlaps =
            ma.startMinutes < mb.endMinutes && mb.startMinutes < ma.endMinutes;
          if (!overlaps) continue;
          const dayLabel =
            sharedDays.map((code) => DAY_LABELS[code] ?? code).join('/');
          const start = Math.max(ma.startMinutes, mb.startMinutes);
          const end = Math.min(ma.endMinutes, mb.endMinutes);
          clashes.push({
            key: `${a.id}-${b.id}-${dayLabel}-${start}`,
            message: `${a.courseCode} Sec ${a.sectionNo} clashes with ${b.courseCode} Sec ${b.sectionNo} on ${dayLabel} (${formatTimeRange(start, end)})`,
          });
        }
      }
    }
  }
  return clashes;
}

function draftEntryToSection(
  entry: NonNullable<StudentDraftPlanResponse['sections']>[number]
): EnrichedSection {
  const raw = (entry.section ?? {}) as Partial<EnrichedSection>;
  const capacity = raw.capacity ?? 0;
  const enrolled = raw.enrolled ?? 0;
  return {
    id: entry.id,
    courseCode: entry.courseCode,
    sectionNo: entry.sectionNo,
    termCode: raw.termCode ?? CURRENT_TERM,
    instructor: raw.instructor ?? 'TBA',
    capacity,
    enrolled,
    waitlisted: raw.waitlisted ?? 0,
    maxRoomCapacity: raw.maxRoomCapacity,
    meetings: raw.meetings ?? [],
    isArchived: raw.isArchived,
    archivedNote: raw.archivedNote,
    courseTitle: entry.course?.title ?? entry.courseCode,
    credits: entry.course?.credits ?? entry.credits,
    department: entry.course?.department,
    prerequisiteCodes: entry.course?.prerequisiteCodes,
    minCreditsRequired: entry.course?.minCreditsRequired,
    availableSeats: raw.availableSeats ?? Math.max(0, capacity - enrolled),
    isFull: raw.isFull ?? enrolled >= capacity,
  };
}

async function fetchAllTermSections(): Promise<EnrichedSection[]> {
  const all: EnrichedSection[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const res = await catalogApi.getSections({
      term: CURRENT_TERM,
      page,
      limit: 500,
      includeArchived: false,
    });
    all.push(...(res.items ?? []));
    totalPages = Math.max(1, res.totalPages ?? 1);
    page += 1;
  } while (page <= totalPages && page <= 20);
  return all;
}

export function ScheduleBuilder() {
  const { colors: c } = useTheme();
  const styles = useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const studentId = session?.studentId;
  const maxCredits = session?.maxCredits ?? 14;
  const isStudent = session?.role === 'student';

  const [selectedDay, setSelectedDay] = useState<DayDef>(DAYS[0]);
  const [picker, setPicker] = useState<PickerState>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const sectionsQuery = useQuery({
    queryKey: ['builderSections', CURRENT_TERM],
    queryFn: fetchAllTermSections,
    enabled: isStudent,
    staleTime: 1000 * 60 * 2,
  });

  const draftPlanQuery = useQuery({
    queryKey: ['draftPlan', studentId],
    queryFn: studentApi.getDraftPlan,
    enabled: isStudent,
    staleTime: 0,
  });

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', studentId],
    queryFn: () => studentApi.getEnrollments(CURRENT_TERM),
    enabled: isStudent,
  });

  const enrolledSections = useMemo<EnrichedSection[]>(
    () => enrollmentsQuery.data?.sections ?? [],
    [enrollmentsQuery.data?.sections]
  );
  const draftEntries = draftPlanQuery.data?.sections ?? [];
  const draftSectionIds = draftPlanQuery.data?.sectionIds ?? [];
  const stagedSections = useMemo<EnrichedSection[]>(
    () => draftEntries.map(draftEntryToSection),
    [draftEntries]
  );

  const stagedIds = useMemo(
    () => new Set(stagedSections.map((section) => section.id)),
    [stagedSections]
  );
  const enrolledIds = useMemo(
    () => new Set(enrolledSections.map((section) => section.id)),
    [enrolledSections]
  );
  const combinedSections = useMemo(
    () => [...enrolledSections, ...stagedSections],
    [enrolledSections, stagedSections]
  );
  const clashes = useMemo(() => detectClashes(combinedSections), [combinedSections]);

  const stagedCredits = useMemo(
    () =>
      Number(
        stagedSections
          .reduce(
            (sum, section) => sum + resolveNsuCredits(section.courseCode, section.credits),
            0
          )
          .toFixed(2)
      ),
    [stagedSections]
  );
  const overCap = stagedCredits > maxCredits;

  const saveDraftMutation = useMutation({
    mutationFn: (sectionIds: string[]) => studentApi.saveDraftPlan(sectionIds),
    onSuccess: (plan) => {
      queryClient.setQueryData(['draftPlan', studentId], plan);
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
    },
    onError: (error: Error) => {
      Alert.alert('Could Not Update Builder', error.message || 'Please try again.');
    },
  });

  const dropMutation = useMutation({
    mutationFn: (section: EnrichedSection) => studentApi.dropSection(section.id),
    onSuccess: (receipt, section) => {
      Alert.alert(
        'Course Dropped',
        `${section.courseCode} Sec ${section.sectionNo} dropped. Remaining load: ${receipt.totalCredits} credits.`
      );
      if (session?.email) {
        void addMobileNotification(session.email, {
          title: `${section.courseCode} removed`,
          message: `${section.courseCode} Sec ${section.sectionNo} was removed from your schedule.`,
          type: 'removed',
          removedSectionId: section.id,
          termCode: section.termCode,
        }).catch(() => undefined);
      }
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
    },
    onError: (error: Error) => {
      Alert.alert('Drop Failed', error.message || 'Could not drop this course.');
    },
  });

  const enrollMutation = useMutation({
    mutationFn: (sectionIds: string[]) => {
      if (!studentId) throw new Error('Student ID is required to register.');
      return studentApi.register({
        studentId,
        termCode: CURRENT_TERM,
        sectionIds,
      });
    },
    onSuccess: async (receipt) => {
      Alert.alert(
        'Enrollment Confirmed',
        `${receipt.transactionId}\nEnrolled in ${receipt.sections.length} section(s) (${receipt.totalCredits} credits).`
      );
      if (session?.email) {
        void addMobileNotification(session.email, {
          title: 'Schedule registered',
          message: `${receipt.sections.length} section(s) and ${receipt.totalCredits} credits were registered from Schedule Builder.`,
          type: 'success',
        }).catch(() => undefined);
      }
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
      try {
        const emptyPlan = await studentApi.saveDraftPlan([]);
        queryClient.setQueryData(['draftPlan', studentId], emptyPlan);
      } catch {
        queryClient.invalidateQueries({ queryKey: ['draftPlan', studentId] });
      }
    },
    onError: (error: Error) => {
      Alert.alert('Enrollment Failed', error.message || 'Could not enroll in the selected sections.');
    },
  });

  const openSlotPicker = useCallback((day: DayDef, slot: TimeSlot) => {
    setSearchQuery('');
    setPicker({ mode: 'slot', day, slot });
  }, []);

  const openSearchPicker = useCallback(() => {
    setSearchQuery('');
    setPicker({ mode: 'search' });
  }, []);

  const handleStage = useCallback(
    (section: EnrichedSection) => {
      if (stagedIds.has(section.id) || enrolledIds.has(section.id)) return;

      const targetCode = section.courseCode.trim().toUpperCase();
      const partnerCode = getTheoryLabPartner(targetCode);
      const replaceCodes = new Set<string>([
        targetCode,
        ...(partnerCode ? [partnerCode] : []),
      ]);

      if (
        enrolledSections.some((existing) =>
          replaceCodes.has(existing.courseCode.trim().toUpperCase())
        )
      ) {
        Alert.alert(
          'Course Already Enrolled',
          `${section.courseCode} is already enrolled. Drop your current section before switching.`
        );
        return;
      }

      // Switching to another section of an already-staged course swaps the
      // old section (and its paired lab, if any) instead of requiring manual removal.
      const removedStagedIds = new Set(
        stagedSections
          .filter((existing) =>
            replaceCodes.has(existing.courseCode.trim().toUpperCase())
          )
          .map((existing) => existing.id)
      );
      const wasPaired = Boolean(
        partnerCode &&
          stagedSections.some(
            (existing) => existing.courseCode.trim().toUpperCase() === partnerCode
          )
      );
      let partnerSection: EnrichedSection | undefined;
      if (partnerCode) {
        const zeroCredit = isZeroCreditLab(partnerCode) || isZeroCreditLab(targetCode);
        const mustPair = zeroCredit || wasPaired;
        if (mustPair) {
          partnerSection = (sectionsQuery.data ?? []).find(
            (candidate) =>
              candidate.courseCode.trim().toUpperCase() === partnerCode &&
              candidate.sectionNo.trim() === section.sectionNo.trim()
          );
          if (!partnerSection) {
            Alert.alert(
              'Matching Section Unavailable',
              `Section ${section.sectionNo} for ${partnerCode} is required to pair with ${section.courseCode}.`
            );
            return;
          }
        }
      }

      const baseSections = combinedSections.filter(
        (existing) => !removedStagedIds.has(existing.id)
      );
      const nextSections = [
        ...baseSections,
        section,
        ...(partnerSection ? [partnerSection] : []),
      ];
      const newClash = detectClashes(nextSections).find(
        (clash) =>
          clash.key.includes(section.id) ||
          (partnerSection ? clash.key.includes(partnerSection.id) : false)
      );
      if (newClash) {
        Alert.alert('Schedule Clash', newClash.message);
        return;
      }
      const removedCredits = stagedSections
        .filter((existing) => removedStagedIds.has(existing.id))
        .reduce(
          (sum, existing) =>
            sum + resolveNsuCredits(existing.courseCode, existing.credits),
          0
        );
      const addedCredits =
        resolveNsuCredits(section.courseCode, section.credits) +
        (partnerSection
          ? resolveNsuCredits(partnerSection.courseCode, partnerSection.credits)
          : 0);
      if (stagedCredits - removedCredits + addedCredits > maxCredits) {
        Alert.alert(
          'Credit Limit Exceeded',
          `Adding ${section.courseCode} would exceed your ${maxCredits}-credit semester cap.`
        );
        return;
      }
      const nextIds = [
        ...draftSectionIds.filter((id) => !removedStagedIds.has(id)),
        section.id,
        ...(partnerSection ? [partnerSection.id] : []),
      ];
      saveDraftMutation.mutate(nextIds);
      if (picker?.mode === 'slot') setPicker(null);
    },
    [
      combinedSections,
      draftSectionIds,
      enrolledIds,
      enrolledSections,
      maxCredits,
      picker,
      saveDraftMutation,
      sectionsQuery.data,
      stagedCredits,
      stagedIds,
      stagedSections,
    ]
  );

  const handleRemoveStaged = useCallback(
    (sectionId: string) => {
      saveDraftMutation.mutate(draftSectionIds.filter((id) => id !== sectionId));
    },
    [draftSectionIds, saveDraftMutation]
  );

  const handleDropEnrolled = useCallback(
    (section: EnrichedSection) => {
      Alert.alert(
        'Drop Course?',
        `Un-enroll from ${section.courseCode} Sec ${section.sectionNo}? The seat will be released immediately.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Drop Course',
            style: 'destructive',
            onPress: () => dropMutation.mutate(section),
          },
        ]
      );
    },
    [dropMutation]
  );

  const handleConfirmEnroll = useCallback(() => {
    if (stagedSections.length === 0) return;
    if (clashes.length > 0) {
      Alert.alert('Resolve Clashes First', clashes[0]?.message ?? 'Your schedule has a clash.');
      return;
    }
    if (overCap) {
      Alert.alert(
        'Credit Limit Exceeded',
        `Your staged load (${stagedCredits} Cr) exceeds the ${maxCredits}-credit cap.`
      );
      return;
    }
    enrollMutation.mutate(stagedSections.map((section) => section.id));
  }, [clashes, enrollMutation, maxCredits, overCap, stagedCredits, stagedSections]);

  if (!isStudent) return null;

  const allSections = sectionsQuery.data ?? [];
  const pickerMatches = (() => {
    if (!picker) return [] as EnrichedSection[];
    const openSections = allSections.filter((section) => {
      if (section.isArchived) return false;
      const available =
        section.availableSeats ?? section.capacity - section.enrolled;
      return available > 0;
    });
    if (picker.mode === 'slot') {
      return openSections
        .filter((section) => matchesSlot(section, picker.day.code, picker.slot))
        .sort(
          (a, b) =>
            a.courseCode.localeCompare(b.courseCode) ||
            a.sectionNo.localeCompare(b.sectionNo)
        );
    }
    const query = searchQuery.trim().toLowerCase();
    if (!query) return [];
    return openSections
      .filter((section) => {
        const haystack = `${section.courseCode} ${section.courseTitle ?? ''} ${section.instructor ?? ''}`.toLowerCase();
        return haystack.includes(query);
      })
      .sort(
        (a, b) =>
          a.courseCode.localeCompare(b.courseCode) ||
          a.sectionNo.localeCompare(b.sectionNo)
      )
      .slice(0, 60);
  })();

  const selectedDaySections = combinedSections.filter((section) =>
    (section.meetings ?? []).some((meeting) =>
      nsuDayCodes(meeting.days).has(selectedDay.code)
    )
  );
  const standardMeetingsOnDay = TIME_SLOTS.flatMap((slot) =>
    selectedDaySections.filter((section) => matchesSlot(section, selectedDay.code, slot))
  );
  const otherMeetingsOnDay = selectedDaySections.filter(
    (section) =>
      !standardMeetingsOnDay.some((matched) => matched.id === section.id)
  );

  return (
    <Card style={styles.card}>
      <SectionHeader
        title="Schedule Builder"
        subtitle="Interactive 7-day routine - tap any slot to browse open sections"
        action={<CalendarDays size={20} color={c.nsuNavy} />}
      />

      <View style={styles.summaryRow}>
        <View style={styles.summaryChip}>
          <Clock size={14} color={c.nsuTeal} />
          <Text style={styles.summaryText}>
            {stagedCredits.toFixed(1)} / {maxCredits}.0 Cr staged
          </Text>
        </View>
        <View
          style={[
            styles.summaryChip,
            clashes.length > 0 && { borderColor: c.error + '55', backgroundColor: c.errorBg },
          ]}
        >
          {clashes.length > 0 ? (
            <AlertTriangle size={14} color={c.error} />
          ) : (
            <CheckCircle2 size={14} color={c.success} />
          )}
          <Text
            style={[
              styles.summaryText,
              { color: clashes.length > 0 ? c.error : c.success },
            ]}
          >
            {clashes.length > 0
              ? `${clashes.length} clash${clashes.length === 1 ? '' : 'es'}`
              : '0 clashes (verified)'}
          </Text>
        </View>
      </View>

      {clashes.length > 0 && (
        <AlertBanner
          variant="error"
          message={clashes.map((clash) => clash.message).join('\n')}
          style={{ marginBottom: Spacing.sm }}
        />
      )}
      {overCap && (
        <AlertBanner
          variant="warning"
          message={`Staged load ${stagedCredits} Cr exceeds your ${maxCredits}-credit cap.`}
          style={{ marginBottom: Spacing.sm }}
        />
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.dayTabs}
      >
        {DAYS.map((day) => {
          const active = selectedDay.code === day.code;
          const count = combinedSections.filter((section) =>
            (section.meetings ?? []).some((meeting) =>
              nsuDayCodes(meeting.days).has(day.code)
            )
          ).length;
          return (
            <TouchableOpacity
              key={day.code}
              onPress={() => setSelectedDay(day)}
              style={[
                styles.dayTab,
                {
                  borderColor: active ? c.nsuTeal : c.border,
                  backgroundColor: active ? c.nsuTeal + '18' : c.background,
                },
              ]}
              accessibilityLabel={`View ${day.full} schedule`}
            >
              <Text
                style={[
                  styles.dayTabLabel,
                  { color: active ? c.nsuTeal : c.textSecondary },
                ]}
              >
                {day.label}
              </Text>
              <Text style={[styles.dayTabCount, { color: active ? c.nsuTeal : c.textMuted }]}>
                {count}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.dayHeadingRow}>
        <Text style={styles.dayHeading}>{selectedDay.full} Routine</Text>
        <TouchableOpacity
          onPress={openSearchPicker}
          style={styles.searchAllButton}
          accessibilityLabel="Search all open sections"
        >
          <Search size={14} color={c.nsuTeal} />
          <Text style={styles.searchAllText}>Search Sections</Text>
        </TouchableOpacity>
      </View>

      {sectionsQuery.isLoading ? (
        <View style={styles.builderLoading}>
          <LoadingSpinner size="small" />
          <Text style={styles.loadingText}>Loading Term 271 sections...</Text>
        </View>
      ) : (
        <>
          {TIME_SLOTS.map((slot) => {
            const slotSections = combinedSections.filter((section) =>
              matchesSlot(section, selectedDay.code, slot)
            );
            const groupBadge =
              selectedDay.code === 'S' || selectedDay.code === 'T'
                ? 'ST'
                : selectedDay.code === 'M' || selectedDay.code === 'W'
                  ? 'MW'
                  : selectedDay.code === 'R' || selectedDay.code === 'A'
                    ? 'RA'
                    : 'DAY';
            return (
              <View key={slot.label} style={[styles.slotRow, { borderColor: c.border }]}>
                <View style={styles.slotTimeCol}>
                  <Text style={styles.slotTimeText}>{slot.label}</Text>
                  <View style={[styles.slotGroupBadge, { backgroundColor: c.indigoBg }]}>
                    <Text style={[styles.slotGroupText, { color: c.indigo }]}>
                      {groupBadge}
                    </Text>
                  </View>
                </View>
                <View style={styles.slotContentCol}>
                  {slotSections.length === 0 ? (
                    <TouchableOpacity
                      style={[styles.emptySlot, { borderColor: c.border }]}
                      onPress={() => openSlotPicker(selectedDay, slot)}
                      activeOpacity={0.75}
                      accessibilityLabel={`Browse ${selectedDay.full} ${slot.label}`}
                    >
                      <Plus size={14} color={c.textMuted} />
                      <Text style={styles.emptySlotText}>Browse slot</Text>
                    </TouchableOpacity>
                  ) : (
                    slotSections.map((section) => {
                      const enrolled = enrolledIds.has(section.id);
                      const meeting = (section.meetings ?? []).find((m) =>
                        matchesSlot({ ...section, meetings: [m] }, selectedDay.code, slot)
                      );
                      return (
                        <View
                          key={section.id}
                          style={[
                            styles.builderSectionCard,
                            {
                              borderColor: enrolled ? c.nsuTeal + '55' : c.border,
                              backgroundColor: enrolled ? c.nsuTeal + '12' : c.background,
                            },
                          ]}
                        >
                          <View style={styles.builderSectionTop}>
                            <Text style={styles.builderCourseCode}>
                              {section.courseCode} - Sec {section.sectionNo}
                            </Text>
                            <Badge variant={enrolled ? 'success' : 'credit'}>
                              {enrolled ? 'Enrolled' : 'Staged'}
                            </Badge>
                          </View>
                          <Text style={styles.builderCourseTitle} numberOfLines={1}>
                            {section.courseTitle ?? section.courseCode}
                          </Text>
                          <View style={styles.builderMetaRow}>
                            <MapPin size={12} color={c.textMuted} />
                            <Text style={styles.builderMetaText}>
                              {meeting?.room || 'TBA'} | {section.instructor || 'TBA'} |{' '}
                              {slotGroupLabel(meeting?.days ?? [selectedDay.label])}
                            </Text>
                          </View>
                          <TouchableOpacity
                            onPress={() =>
                              enrolled
                                ? handleDropEnrolled(section)
                                : handleRemoveStaged(section.id)
                            }
                            style={styles.removeStagedButton}
                            accessibilityLabel={
                              enrolled
                                ? `Drop ${section.courseCode}`
                                : `Remove ${section.courseCode} from staged plan`
                            }
                          >
                            <Trash2 size={13} color={c.error} />
                            <Text style={styles.removeStagedText}>
                              {enrolled ? 'Drop Course' : 'Remove'}
                            </Text>
                          </TouchableOpacity>
                        </View>
                      );
                    })
                  )}
                </View>
              </View>
            );
          })}

          {otherMeetingsOnDay.length > 0 && (
            <View style={styles.otherMeetings}>
              <Text style={styles.otherMeetingsTitle}>Other Meetings on {selectedDay.full}</Text>
              {otherMeetingsOnDay.map((section) => {
                const enrolled = enrolledIds.has(section.id);
                const meetings = (section.meetings ?? []).filter((meeting) =>
                  nsuDayCodes(meeting.days).has(selectedDay.code)
                );
                return (
                  <View key={section.id} style={styles.otherMeetingRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.builderCourseCode}>
                        {section.courseCode} - Sec {section.sectionNo}
                      </Text>
                      <Text style={styles.builderMetaText}>
                        {meetings
                          .map(
                            (meeting) =>
                              `${formatTimeRange(meeting.startMinutes, meeting.endMinutes)} | ${meeting.room || 'TBA'}`
                          )
                          .join(', ')}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() =>
                        enrolled
                          ? handleDropEnrolled(section)
                          : handleRemoveStaged(section.id)
                      }
                      style={styles.removeStagedButton}
                    >
                      <Trash2 size={13} color={c.error} />
                      <Text style={styles.removeStagedText}>
                        {enrolled ? 'Drop Course' : 'Remove'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}

      {stagedSections.length > 0 && (
        <View style={styles.stagedList}>
          <Text style={styles.stagedListTitle}>
            Builder Selection ({stagedSections.length})
          </Text>
          {stagedSections.map((section) => (
            <View key={section.id} style={styles.stagedRow}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.builderCourseCode}>
                  {section.courseCode} - Sec {section.sectionNo}
                </Text>
                <Text style={styles.builderMetaText} numberOfLines={1}>
                  {section.courseTitle ?? section.courseCode} |{' '}
                  {resolveNsuCredits(section.courseCode, section.credits).toFixed(1)} Cr
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => handleRemoveStaged(section.id)}
                style={styles.removeStagedButton}
                accessibilityLabel={`Remove ${section.courseCode}`}
              >
                <Trash2 size={13} color={c.error} />
                <Text style={styles.removeStagedText}>Remove</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      <Button
        title={
          enrollMutation.isPending
            ? 'Confirming...'
            : `Confirm & Enroll (${stagedCredits.toFixed(1)} Cr)`
        }
        onPress={handleConfirmEnroll}
        loading={enrollMutation.isPending}
        disabled={
          enrollMutation.isPending ||
          stagedSections.length === 0 ||
          clashes.length > 0 ||
          overCap
        }
        leftIcon={<ShieldCheck size={18} color="#FFFFFF" />}
        style={{ marginTop: Spacing.sm }}
      />

      <Modal
        visible={picker !== null}
        onClose={() => setPicker(null)}
        title={
          picker?.mode === 'slot'
            ? `${picker.day.full} - ${picker.slot.label}`
            : 'Search Open Sections'
        }
      >
        <View>
          {picker?.mode === 'slot' && (
            <Text style={styles.pickerSubtitle}>
              Open Term 271 sections in this exact day and time slot
            </Text>
          )}
          {picker?.mode === 'search' && (
            <Input
              placeholder="Search code, title, or faculty (e.g. CSE 327)"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="characters"
            />
          )}
          {sectionsQuery.isLoading ? (
            <View style={styles.builderLoading}>
              <LoadingSpinner size="small" />
            </View>
          ) : pickerMatches.length === 0 ? (
            <Text style={styles.pickerEmpty}>
              {picker?.mode === 'search' && !searchQuery.trim()
                ? 'Type a course code, title, or faculty to find open sections.'
                : 'No open-seat sections match this selection.'}
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: 380 }} showsVerticalScrollIndicator={false}>
              {pickerMatches.map((section) => {
                const isSelected =
                  stagedIds.has(section.id) || enrolledIds.has(section.id);
                const targetCode = section.courseCode.trim().toUpperCase();
                const partnerCode = getTheoryLabPartner(targetCode);
                const switchTarget =
                  !isSelected &&
                  stagedSections.some(
                    (existing) =>
                      existing.courseCode.trim().toUpperCase() === targetCode ||
                      (partnerCode !== null &&
                        existing.courseCode.trim().toUpperCase() === partnerCode)
                  );
                const available =
                  section.availableSeats ?? section.capacity - section.enrolled;
                const meeting = section.meetings?.[0];
                const credits = resolveNsuCredits(section.courseCode, section.credits);
                return (
                  <View
                    key={section.id}
                    style={[styles.pickerRow, { borderColor: c.border }]}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.builderCourseCode}>
                        {section.courseCode} - Sec {section.sectionNo}
                      </Text>
                      <Text style={styles.builderCourseTitle} numberOfLines={1}>
                        {section.courseTitle ?? section.courseCode}
                      </Text>
                      <Text style={styles.builderMetaText} numberOfLines={1}>
                        {section.instructor || 'TBA'} | {meeting?.room || 'TBA'} |{' '}
                        {meeting
                          ? `${formatNsuDays(meeting.days)} ${formatTimeRange(meeting.startMinutes, meeting.endMinutes)}`
                          : 'TBA'}{' '}
                        | {available} seats | {credits.toFixed(1)} Cr
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => handleStage(section)}
                      disabled={isSelected}
                      style={[
                        styles.addButton,
                        {
                          backgroundColor: isSelected ? c.border : c.nsuNavy,
                        },
                      ]}
                      accessibilityLabel={
                        switchTarget
                          ? `Switch to ${section.courseCode} Sec ${section.sectionNo}`
                          : `Add ${section.courseCode} Sec ${section.sectionNo}`
                      }
                    >
                      <Text style={styles.addButtonText}>
                        {isSelected
                          ? 'Added'
                          : switchTarget
                            ? `Switch to Sec ${section.sectionNo}`
                            : 'Add'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </Modal>
    </Card>
  );
}

const createStyles = (c: ThemeColors) =>
  StyleSheet.create({
    card: {
      marginBottom: Spacing.md,
    },
    summaryRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: Spacing.xs,
      marginBottom: Spacing.sm,
    },
    summaryChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 5,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
    },
    summaryText: {
      ...Typography.smallBold,
      color: c.textSecondary,
    },
    dayTabs: {
      flexDirection: 'row',
      gap: Spacing.xs,
      paddingVertical: Spacing.xs,
    },
    dayTab: {
      alignItems: 'center',
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 6,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      minWidth: 44,
    },
    dayTabLabel: {
      ...Typography.smallBold,
    },
    dayTabCount: {
      ...Typography.small,
      fontSize: 10,
    },
    dayHeadingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.sm,
      marginTop: Spacing.sm,
      marginBottom: Spacing.xs,
    },
    dayHeading: {
      ...Typography.bodyBold,
      color: c.textPrimary,
    },
    searchAllButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 5,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
    },
    searchAllText: {
      ...Typography.smallBold,
      color: c.nsuTeal,
    },
    builderLoading: {
      alignItems: 'center',
      paddingVertical: Spacing.lg,
      gap: Spacing.xs,
    },
    loadingText: {
      ...Typography.small,
      color: c.textMuted,
    },
    slotRow: {
      flexDirection: 'row',
      alignItems: 'stretch',
      gap: Spacing.sm,
      paddingVertical: Spacing.sm,
      borderTopWidth: 1,
    },
    slotTimeCol: {
      width: 84,
      justifyContent: 'center',
      gap: 4,
    },
    slotTimeText: {
      ...Typography.small,
      ...Typography.numeric,
      color: c.textSecondary,
      fontSize: 11,
    },
    slotGroupBadge: {
      alignSelf: 'flex-start',
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: BorderRadius.sm,
    },
    slotGroupText: {
      ...Typography.small,
      fontSize: 10,
      fontWeight: '700',
    },
    slotContentCol: {
      flex: 1,
      minWidth: 0,
      gap: Spacing.xs,
    },
    emptySlot: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      minHeight: 42,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderStyle: 'dashed',
      backgroundColor: c.background,
    },
    emptySlotText: {
      ...Typography.small,
      color: c.textMuted,
    },
    builderSectionCard: {
      borderWidth: 1,
      borderRadius: BorderRadius.sm,
      padding: Spacing.sm,
      gap: 3,
    },
    builderSectionTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: Spacing.xs,
    },
    builderCourseCode: {
      ...Typography.smallBold,
      ...Typography.numericBold,
      color: c.textPrimary,
      fontSize: 13,
    },
    builderCourseTitle: {
      ...Typography.small,
      color: c.textSecondary,
    },
    builderMetaRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    builderMetaText: {
      ...Typography.small,
      color: c.textMuted,
      fontSize: 11,
      flexShrink: 1,
    },
    removeStagedButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      paddingHorizontal: 7,
      paddingVertical: 4,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.error + '50',
      backgroundColor: c.error + '10',
      marginTop: 3,
    },
    removeStagedText: {
      ...Typography.small,
      color: c.error,
      fontSize: 11,
      fontWeight: '600',
    },
    otherMeetings: {
      marginTop: Spacing.sm,
      gap: Spacing.xs,
    },
    otherMeetingsTitle: {
      ...Typography.smallBold,
      color: c.textSecondary,
    },
    otherMeetingRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      padding: Spacing.sm,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
    },
    stagedList: {
      marginTop: Spacing.sm,
      gap: Spacing.xs,
    },
    stagedListTitle: {
      ...Typography.smallBold,
      color: c.textSecondary,
      textTransform: 'uppercase',
    },
    stagedRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingVertical: Spacing.xs,
      borderBottomWidth: 1,
      borderBottomColor: c.border,
    },
    pickerSubtitle: {
      ...Typography.small,
      color: c.textSecondary,
      marginBottom: Spacing.sm,
    },
    pickerEmpty: {
      ...Typography.caption,
      color: c.textMuted,
      textAlign: 'center',
      paddingVertical: Spacing.lg,
    },
    pickerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.sm,
      paddingVertical: Spacing.sm,
      borderBottomWidth: 1,
    },
    addButton: {
      paddingHorizontal: Spacing.sm + 2,
      paddingVertical: 7,
      borderRadius: BorderRadius.sm,
    },
    addButtonText: {
      ...Typography.smallBold,
      color: '#FFFFFF',
    },
  });
