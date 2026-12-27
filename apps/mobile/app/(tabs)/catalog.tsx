import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Student Course Radar Tab
 * Server-side paginated catalog with department filters, search, and enrollment
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  FlatList,
  RefreshControl,
  Alert,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Text, TextInput } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import {
  catalogApi,
  studentApi,
  resolveNsuCredits,
  isZeroCreditLab,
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
  Input,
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
  Trash2,
  Sparkles,
} from 'lucide-react-native';
import { CURRENT_TERM, DEPARTMENT_FILTERS } from '@/constants/api';
import { EnrichedSection, SeatRequest } from '@/types/api';
import { completedCourseColor, courseColorStyle, type CourseColorState } from '@/lib/courseState';
import { formatNsuSchedule } from '@/lib/schedule';
import { addMobileNotification } from '@/lib/notifications';
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L', 'CSE 215': 'CSE 215L', 'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L', 'CSE 311': 'CSE 311L', 'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L', 'PHY 108': 'PHY 108L', 'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L', 'EEE 141': 'EEE 141L', 'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L', 'EEE 311': 'EEE 311L', 'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L',
};

function theoryLabPair(courseCode: string): [string, string] | null {
  const code = courseCode.trim().toUpperCase();
  const theory = code.endsWith('L') ? code.slice(0, -1) : code;
  const lab = THEORY_LAB_PAIRS[theory];
  return lab ? [theory, lab] : null;
}

function studentTrailPrefixes(programCode: string): string[] {
  const code = programCode.trim().toUpperCase();
  const prefixes: Record<string, string[]> = {
    CSE: ['CSE'],
    EEE: ['EEE', 'ECE', 'ETE'],
    BBA: ['BBA', 'ACT', 'FIN', 'MGT', 'MKT', 'MIS', 'BUS', 'INB', 'HRM', 'SCM'],
    ARCH: ['ARC', 'ARCH'],
  };
  return prefixes[code] ?? [code];
}

const QUICK_SEAT_REASONS = [
  'Graduating senior - final core requirement',
  'Only section that fits my program track this term',
  'Need this section to avoid a timetable clash',
  'Must retake this course this term for my degree audit',
] as const;

const DAILY_QUOTES = [
  { quote: 'Education is the most powerful weapon which you can use to change the world.', author: 'Nelson Mandela' },
  { quote: 'The expert in anything was once a beginner. Keep showing up, one course at a time.', author: 'Helen Hayes' },
  { quote: 'Success is the sum of small efforts, repeated day in and day out.', author: 'Robert Collier' },
  { quote: 'Do not wait to strike till the iron is hot; but make it hot by striking.', author: 'William Butler Yeats' },
  { quote: 'An investment in knowledge pays the best interest.', author: 'Benjamin Franklin' },
  { quote: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
] as const;

const utcDate = () => new Date().toISOString().slice(0, 10);

export default function CatalogScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('All');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [stagingSections, setStagingSections] = useState<Set<string>>(new Set());
  const [quoteDate, setQuoteDate] = useState(utcDate);
  const programTrailTab = session?.programCode ? `${session.programCode} Trail Courses` : null;
  const departmentTabs = [...DEPARTMENT_FILTERS, ...(programTrailTab ? [programTrailTab] : [])];

  // Full-section seat requests (routed exclusively to ITN)
  const [requestTarget, setRequestTarget] = useState<EnrichedSection | null>(null);
  const [requestReason, setRequestReason] = useState('');
  const [requestError, setRequestError] = useState<string | null>(null);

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
        department: selectedDepartment === programTrailTab
          ? undefined
          : selectedDepartment !== 'All' ? selectedDepartment : undefined,
        search: debouncedSearch || undefined,
        page: pageParam,
        limit: selectedDepartment === programTrailTab ? 1000 : 25,
        includeArchived: selectedDepartment === 'Archived ITN',
      }),
    getNextPageParam: (lastPage) =>
      lastPage.page < lastPage.totalPages ? lastPage.page + 1 : undefined,
    staleTime: 1000 * 60 * 2,
  });

  const sections = useMemo(
    () => {
      const allSections = sectionsData?.pages.flatMap((page) => page.items) ?? [];
      if (selectedDepartment !== programTrailTab || !session?.programCode) return allSections;
      const prefixes = studentTrailPrefixes(session.programCode);
      return allSections.filter((section) => prefixes.some((prefix) =>
        new RegExp(`^${prefix} 4\\d{2}[A-Z]?$`).test(section.courseCode.toUpperCase())
      ));
    },
    [sectionsData, selectedDepartment, programTrailTab, session?.programCode]
  );
  const totalSections = selectedDepartment === programTrailTab
    ? sections.length
    : sectionsData?.pages[0]?.total ?? 0;
  const isStudent = session?.role === 'student';

  const seatRequestsQuery = useQuery({
    queryKey: ['studentSeatRequests'],
    queryFn: studentApi.listMySeatRequests,
    enabled: isStudent,
    staleTime: 1000 * 15,
    refetchInterval: 15000,
  });

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', session?.studentId],
    queryFn: () => studentApi.getEnrollments(),
    enabled: isStudent,
    staleTime: 1000 * 30,
  });
  const enrolledSections = enrollmentsQuery.data?.sections ?? [];
  const academicRecordQuery = useQuery({
    queryKey: ['completedCourses', session?.studentId],
    queryFn: studentApi.getCompletedCourses,
    enabled: isStudent,
    staleTime: 1000 * 30,
  });
  const transcript = academicRecordQuery.data?.completedCourses ?? [];
  const draftPlanQuery = useQuery({
    queryKey: ['draftPlan', session?.studentId],
    queryFn: studentApi.getDraftPlan,
    enabled: isStudent,
    staleTime: 0,
    refetchInterval: 5000,
  });
  const saveDraftPlanMutation = useMutation({
    mutationFn: (sectionIds: string[]) => studentApi.saveDraftPlan(sectionIds),
    onSuccess: (plan) => {
      queryClient.setQueryData(['draftPlan', session?.studentId], plan);
    },
    onError: (error: Error) => {
      Alert.alert('Draft Plan Sync Failed', error.message);
      queryClient.invalidateQueries({ queryKey: ['draftPlan', session?.studentId] });
    },
  });
  const draftPlan = draftPlanQuery.data;
  const draftSectionIds = draftPlan?.sectionIds ?? [];
  const draftCredits = draftPlan?.sections?.reduce((sum, section) => sum + section.credits, 0) ?? 0;
  const maxCredits = session?.maxCredits ?? 14;
  const quoteIndex = quoteDate.split('').reduce((sum, character) => sum + character.charCodeAt(0), 0) % DAILY_QUOTES.length;
  const dailyQuote = DAILY_QUOTES[quoteIndex];

  useEffect(() => {
    const now = new Date();
    const nextMidnightUtc = new Date(`${utcDate()}T00:00:00.000Z`);
    nextMidnightUtc.setUTCDate(nextMidnightUtc.getUTCDate() + 1);
    const timer = setTimeout(() => setQuoteDate(utcDate()), nextMidnightUtc.getTime() - now.getTime());
    return () => clearTimeout(timer);
  }, [quoteDate]);

  const passedCourseCodes = new Set(
    transcript
      .filter((course) => !['F', 'I', 'W'].includes(course.grade.trim().toUpperCase()))
      .map((course) => course.code.trim().toUpperCase())
  );

  const hasBelowBPriorAttempt = (courseCodes: ReadonlyArray<string>): boolean => {
    const targets = new Set(courseCodes.map((code) => code.trim().toUpperCase()));
    return transcript.some((course) => {
      if (!targets.has(course.code.trim().toUpperCase())) return false;
      const grade = course.grade.trim().toUpperCase();
      const points: Record<string, number> = {
        A: 4, 'A-': 3.7, 'B+': 3.3, B: 3, 'B-': 2.7, 'C+': 2.3, C: 2,
        'C-': 1.7, 'D+': 1.3, D: 1, F: 0,
      };
      return grade === 'I' || grade === 'W' || (points[grade] !== undefined && points[grade] < 3.3);
    });
  };

  /** Un-staging either half of a same-section theory/lab pair removes both. */
  const unstageDraftSection = (sectionId: string) => {
    const removeIds = new Set<string>([sectionId]);
    const target = (draftPlan?.sections ?? []).find((entry) => entry.id === sectionId);
    if (target) {
      const pair = theoryLabPair(target.courseCode);
      if (pair) {
        const [theory, lab] = pair;
        const targetCode = target.courseCode.trim().toUpperCase();
        const counterpart = targetCode === theory ? lab : theory;
        const partner = (draftPlan?.sections ?? []).find(
          (entry) =>
            entry.courseCode.trim().toUpperCase() === counterpart &&
            entry.sectionNo.trim() === target.sectionNo.trim()
        );
        if (partner) removeIds.add(partner.id);
      }
    }
    saveDraftPlanMutation.mutate(draftSectionIds.filter((id) => !removeIds.has(id)));
  };

  const findMatchingPartner = async (
    section: EnrichedSection,
    counterpart: string
  ): Promise<{ id: string; courseCode: string; sectionNo: string; credits: number } | null> => {
    const inDraft = (draftPlan?.sections ?? []).find(
      (entry) =>
        entry.courseCode.trim().toUpperCase() === counterpart &&
        entry.sectionNo.trim() === section.sectionNo.trim()
    );
    if (inDraft) {
      return {
        id: inDraft.id,
        courseCode: inDraft.courseCode,
        sectionNo: inDraft.sectionNo,
        credits: inDraft.credits,
      };
    }
    const inCatalog = sections.find(
      (candidate) =>
        candidate.courseCode.trim().toUpperCase() === counterpart &&
        candidate.sectionNo.trim() === section.sectionNo.trim()
    );
    if (inCatalog) {
      return {
        id: inCatalog.id,
        courseCode: inCatalog.courseCode,
        sectionNo: inCatalog.sectionNo,
        credits: resolveNsuCredits(inCatalog.courseCode, inCatalog.credits),
      };
    }
    const result = await catalogApi.getSections({
      term: CURRENT_TERM,
      search: counterpart,
      page: 1,
      limit: 500,
    });
    const found = result.items.find(
      (candidate) =>
        candidate.courseCode.trim().toUpperCase() === counterpart &&
        candidate.sectionNo.trim() === section.sectionNo.trim()
    );
    return found
      ? {
          id: found.id,
          courseCode: found.courseCode,
          sectionNo: found.sectionNo,
          credits: resolveNsuCredits(found.courseCode, found.credits),
        }
      : null;
  };

  const toggleDraftSection = async (section: EnrichedSection) => {
    if (draftSectionIds.includes(section.id)) {
      unstageDraftSection(section.id);
      return;
    }
    const targetCode = section.courseCode.trim().toUpperCase();
    const pair = theoryLabPair(targetCode);
    let partner: { id: string; courseCode: string; sectionNo: string; credits: number } | null = null;
    if (pair) {
      const [theory, lab] = pair;
      const counterpart = targetCode === theory ? lab : theory;
      const zeroCreditLab = isZeroCreditLab(lab);
      const completedCounterpart = passedCourseCodes.has(counterpart);
      const retakeAttempt = hasBelowBPriorAttempt([targetCode, counterpart]);
      // 0.0 Cr labs always pair same-section (even on retake); 1.0 Cr labs
      // only require pairing on the first attempt.
      const requiresPairing = zeroCreditLab || (!completedCounterpart && !retakeAttempt);
      if (requiresPairing) {
        partner = await findMatchingPartner(section, counterpart);
        if (!partner) {
          Alert.alert(
            'Matching Section Unavailable',
            zeroCreditLab
              ? `0.0 Cr lab ${lab} must always be taken together with ${theory} in the same section (${section.sectionNo.trim()}).`
              : `First-time enrollment in ${theory} requires ${lab} in the same section (${section.sectionNo.trim()}).`
          );
          return;
        }
      }
    }

    const partnerAlreadyStaged = Boolean(partner && draftSectionIds.includes(partner.id));
    const removeCodes = new Set<string>([targetCode]);
    if (partner && !partnerAlreadyStaged) removeCodes.add(partner.courseCode.trim().toUpperCase());
    const remainingIds = draftSectionIds.filter((id) => {
      if (id === section.id) return false;
      const entry = (draftPlan?.sections ?? []).find((candidate) => candidate.id === id);
      if (!entry) return true;
      return !removeCodes.has(entry.courseCode.trim().toUpperCase());
    });
    const baseCredits = (draftPlan?.sections ?? [])
      .filter((entry) => remainingIds.includes(entry.id))
      .reduce((sum, entry) => sum + entry.credits, 0);
    const sectionCredits = resolveNsuCredits(section.courseCode, section.credits);
    const partnerCredits =
      partner && !partnerAlreadyStaged
        ? resolveNsuCredits(partner.courseCode, partner.credits)
        : 0;
    if (baseCredits + sectionCredits + partnerCredits > maxCredits) {
      Alert.alert(
        'Credit Cap Reached',
        `This staged plan would total ${(baseCredits + sectionCredits + partnerCredits).toFixed(1)} / ${maxCredits}.0 credits.`
      );
      return;
    }
    const nextIds = [
      ...remainingIds,
      section.id,
      ...(partner && !partnerAlreadyStaged ? [partner.id] : []),
    ];
    saveDraftPlanMutation.mutate(nextIds);
  };

  const dropMutation = useMutation({
    mutationFn: (section: EnrichedSection) => studentApi.dropSection(section.id),
    onSuccess: (receipt, section) => {
      Alert.alert(
        'Course Dropped',
        `Remaining load: ${receipt.totalCredits} credits.`
      );
      if (session?.email) {
        void addMobileNotification(session.email, {
          title: `${section.courseCode} removed`,
          message: `${section.courseCode} Sec ${section.sectionNo} was removed from your schedule.`,
          type: 'removed',
          removedSectionId: section.id,
          termCode: section.termCode,
        }).catch((error) => console.error('Could not save drop notification:', error));
      }
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
    },
    onError: (err: any) => {
      Alert.alert('Drop Failed', err?.message ?? 'Could not drop this course. Please try again.');
    },
  });

  const confirmDrop = (section: EnrichedSection) => {
    Alert.alert(
      'Drop Course?',
      `Un-enroll from ${section.courseCode} (Sec ${section.sectionNo})? The seat will be released immediately.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Drop',
          style: 'destructive',
          onPress: () => dropMutation.mutate(section),
        },
      ]
    );
  };

  const createSeatRequestMutation = useMutation({
    mutationFn: ({ sectionId, reason }: { sectionId: string; reason: string }) =>
      studentApi.createSeatRequest(sectionId, reason),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['studentSeatRequests'] });
      setRequestTarget(null);
      setRequestReason('');
      setRequestError(null);
      Alert.alert(
        res.alreadyPending ? 'Already Pending' : 'Seat Request Submitted',
        res.alreadyPending
          ? `You already have a pending request for ${res.request.courseCode} Sec ${res.request.sectionNumber}. Intisar Tahmid Naheen [ITN] has been notified.`
          : `${res.request.courseCode} Sec ${res.request.sectionNumber} was sent to Intisar Tahmid Naheen [ITN] only. Approve expands capacity +1 and auto-enrolls you live.`
      );
    },
    onError: (err: Error) => {
      setRequestError(err.message ?? 'Could not submit the seat request.');
    },
  });

  const seatRequestFor = (sectionId: string): SeatRequest | undefined => {
    const matches = (seatRequestsQuery.data?.requests ?? [])
      .filter((req) => req.sectionId === sectionId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    return matches.find((req) => req.status === 'pending') ?? matches[0];
  };

  const openSeatRequestModal = (section: EnrichedSection) => {
    setRequestTarget(section);
    setRequestReason('');
    setRequestError(null);
  };

  const submitSeatRequest = () => {
    if (!requestTarget) return;
    const reason = requestReason.trim();
    if (reason.length < 2) {
      setRequestError('Please provide a brief reason (at least 2 characters).');
      return;
    }
    createSeatRequestMutation.mutate({ sectionId: requestTarget.id, reason });
  };

  const handleRefresh = () => {
    refetch();
    if (isStudent) seatRequestsQuery.refetch();
  };

  const handleStageSection = async (section: EnrichedSection) => {
    if (!isStudent || !session?.studentId) {
      Alert.alert(
        'Student Account Required',
        'Please sign in with a student account to enroll in sections.'
      );
      return;
    }

    const alreadyEnrolled = enrolledSections.find(
      (enrollment) => enrollment.courseCode.trim().toUpperCase() === section.courseCode.trim().toUpperCase()
    );
    if (alreadyEnrolled) {
      Alert.alert(
        'Course Already Enrolled',
        `Already enrolled in ${section.courseCode} (Sec ${alreadyEnrolled.sectionNo}). Drop your current section before switching.`
      );
      return;
    }

    let registrationSections: EnrichedSection[] = [section];
    let pairedNotice = '';
    const pair = theoryLabPair(section.courseCode);
    if (pair) {
      const [theory, lab] = pair;
      const targetCode = section.courseCode.trim().toUpperCase();
      const counterpart = targetCode === theory ? lab : theory;
      const zeroCreditLab = isZeroCreditLab(lab);
      const completedCounterpart = passedCourseCodes.has(counterpart);
      const hasRetakeAttempt = hasBelowBPriorAttempt([targetCode, counterpart]);
      // 0.0 Cr labs must always be paired with the parent theory in the exact
      // same section (even on retake). 1.0 Cr lab retakes may be standalone.
      const requiresPairing = zeroCreditLab || (!completedCounterpart && !hasRetakeAttempt);

      if (requiresPairing) {
        let partner = sections.find(
          (candidate) =>
            candidate.courseCode.trim().toUpperCase() === counterpart &&
            candidate.sectionNo.trim() === section.sectionNo.trim()
        );
        if (!partner) {
          const result = await catalogApi.getSections({
            term: CURRENT_TERM,
            search: counterpart,
            page: 1,
            limit: 500,
          });
          partner = result.items.find(
            (candidate) =>
              candidate.courseCode.trim().toUpperCase() === counterpart &&
              candidate.sectionNo.trim() === section.sectionNo.trim()
          );
        }
        if (!partner) {
          Alert.alert(
            'Matching Section Unavailable',
            zeroCreditLab
              ? `0.0 Cr lab ${lab} must always be taken together with ${theory} in the same section (${section.sectionNo}).`
              : `First-time enrollment in ${theory} requires ${lab} in the same section (${section.sectionNo}).`
          );
          return;
        }
        if (!enrolledSections.some((enrollment) => enrollment.id === partner!.id)) {
          registrationSections = [section, partner];
          pairedNotice = `Auto-paired ${counterpart} Sec ${partner.sectionNo} with ${section.courseCode} Sec ${section.sectionNo}.\n`;
        }
      }
    }

    setStagingSections((prev) => {
      const next = new Set(prev);
      registrationSections.forEach((entry) => next.add(entry.id));
      return next;
    });

    try {
      const receipt = await studentApi.register({
        studentId: session.studentId,
        termCode: CURRENT_TERM,
        sectionIds: registrationSections.map((entry) => entry.id),
      });
      if (session.email) {
        void addMobileNotification(session.email, {
          title: `${section.courseCode} enrolled`,
          message: `${registrationSections.map((entry) => `${entry.courseCode} Sec ${entry.sectionNo}`).join(' + ')} was added to your schedule.`,
          type: 'success',
        }).catch((error) => console.error('Could not save enrollment notification:', error));
      }
      Alert.alert(
        'Enrolled Successfully',
        `${pairedNotice}${registrationSections.map((entry) => `${entry.courseCode} Sec ${entry.sectionNo}`).join(' + ')}\nReceipt: ${receipt.transactionId}`
      );
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
    } catch (err: any) {
      Alert.alert('Enrollment Failed', err?.message ?? 'Failed to enroll. Please try again.');
    } finally {
      setStagingSections((prev) => {
        const next = new Set(prev);
        registrationSections.forEach((entry) => next.delete(entry.id));
        return next;
      });
    }
  };

  return (
    <ScreenWithoutScroll style={styles.screenContainer}>
      {/* Header with Search */}
      <View style={styles.header}>
        <View style={styles.searchContainer}>
          <Search size={18} color={c.textMuted} style={styles.searchIcon} />
          <TextInput
            placeholder="Search courses, sections, faculty..."
            placeholderTextColor={c.textMuted}
            value={searchQuery}
            onChangeText={setSearchQuery}
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={8}>
              <X size={18} color={c.textMuted} />
            </TouchableOpacity>
          )}
        </View>
        <TouchableOpacity
          style={styles.filterButton}
          onPress={() => setShowFilters(true)}
          accessibilityLabel="Department Filters"
        >
          <Filter size={22} color={c.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Department Filter Pills */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterPillsContainer}
        style={styles.filterPillsScroll}
      >
        {departmentTabs.map((dept) => (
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
        <Text style={[styles.resultsText, Typography.numeric]}>
          {totalSections} section{totalSections !== 1 ? 's' : ''} found
        </Text>
      </View>

      {isStudent && (
        <View style={styles.enrolledStrip}>
          <Text style={styles.enrolledStripLabel}>
            My Selection ({draftSectionIds.length}) • {draftCredits.toFixed(1)} / {maxCredits}.0 CR
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.enrolledChipsRow}>
              {(draftPlan?.sections ?? []).map((section) => (
                <View key={section.id} style={styles.enrolledChip}>
                  <Text style={styles.enrolledChipText}>
                    {section.courseCode} · Sec {section.sectionNo}
                  </Text>
                  <TouchableOpacity
                    style={styles.enrolledDropButton}
                    disabled={saveDraftPlanMutation.isPending}
                    onPress={() => unstageDraftSection(section.id)}
                    accessibilityLabel={`Unstage ${section.courseCode}`}
                  >
                    <X size={12} color={c.error} />
                  </TouchableOpacity>
                </View>
              ))}
              {draftSectionIds.length === 0 && (
                <Text style={styles.enrolledChipText}>No courses staged yet</Text>
              )}
            </View>
          </ScrollView>
        </View>
      )}

      {/* My Enrolled Sections with Drop / Un-Enroll */}
      {isStudent && enrolledSections.length > 0 && (
        <View style={styles.enrolledStrip}>
          <Text style={styles.enrolledStripLabel}>
            Enrolled ({enrolledSections.length}) • {enrollmentsQuery.data?.totalCredits ?? 0} Cr
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.enrolledChipsRow}>
              {enrolledSections.map((section) => (
                <View key={section.id} style={styles.enrolledChip}>
                  <Text style={styles.enrolledChipText}>
                    {section.courseCode} · Sec {section.sectionNo}
                  </Text>
                  <TouchableOpacity
                    style={styles.enrolledDropButton}
                    disabled={dropMutation.isPending}
                    onPress={() => confirmDrop(section)}
                    accessibilityLabel={`Drop ${section.courseCode}`}
                  >
                    <Trash2 size={12} color={c.error} />
                    <Text style={styles.enrolledDropText}>Drop</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </View>
          </ScrollView>
        </View>
      )}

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
          renderItem={({ item }) => {
            const completed = transcript.find(
              (course) => course.code.trim().toUpperCase() === item.courseCode.trim().toUpperCase()
            );
            const missingPrerequisites = (item.prerequisiteCodes ?? []).some(
              (code) => !passedCourseCodes.has(code.trim().toUpperCase())
            );
            const belowCreditFloor =
              item.minCreditsRequired !== undefined &&
              (academicRecordQuery.data?.creditsCompleted ?? 0) < item.minCreditsRequired;
            const courseState: CourseColorState = completed
              ? completedCourseColor(completed.grade)
              : missingPrerequisites || belowCreditFloor
              ? 'prerequisite-locked'
              : 'new';
            const enrolledSectionNo = enrolledSections.find(
              (enrollment) => enrollment.courseCode.trim().toUpperCase() === item.courseCode.trim().toUpperCase()
            )?.sectionNo;
            const targetCode = item.courseCode.trim().toUpperCase();
            const pair = theoryLabPair(targetCode);
            const partnerCode = pair ? (targetCode === pair[0] ? pair[1] : pair[0]) : null;
            const isDraftStaged = draftSectionIds.includes(item.id);
            const switchTarget =
              !isDraftStaged &&
              (draftPlan?.sections ?? []).some((entry) => {
                const code = entry.courseCode.trim().toUpperCase();
                return code === targetCode || (partnerCode !== null && code === partnerCode);
              });

            return (
              <SectionCard
                section={item}
                canEnroll={isStudent}
                isStaging={stagingSections.has(item.id)}
                isStaged={isDraftStaged}
                switchTarget={switchTarget}
                isSavingDraft={saveDraftPlanMutation.isPending}
                onToggleStage={() => toggleDraftSection(item)}
                onPress={() => handleStageSection(item)}
                seatRequest={seatRequestFor(item.id)}
                onRequestSeat={() => openSeatRequestModal(item)}
                courseState={courseState}
                enrolledSectionNo={enrolledSectionNo}
              />
            );
          }}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={isStudent ? (
            <Card style={{ marginBottom: Spacing.sm }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
                <Sparkles size={16} color={c.nsuTeal} />
                <Text style={[Typography.captionBold, { color: c.nsuTeal }]}>Daily Academic Motivation</Text>
              </View>
              <Text style={[Typography.body, { color: c.textPrimary, marginTop: 6 }]}>
                “{dailyQuote.quote}”
              </Text>
              <Text style={[Typography.caption, { color: c.textMuted, marginTop: 4 }]}>
                — {dailyQuote.author}
              </Text>
            </Card>
          ) : null}
          ListEmptyComponent={
            <EmptyState
              title="No Sections Found"
              subtitle={
                debouncedSearch
                  ? `No sections match "${debouncedSearch}" in ${selectedDepartment}`
                  : `No sections available in ${selectedDepartment}`
              }
              icon={<BookOpen size={48} color={c.textMuted} />}
            />
          }
          ListFooterComponent={
            hasNextPage ? (
              <View style={styles.loadMoreContainer}>
                {isFetchingNextPage ? (
                  <ActivityIndicator size="small" color={c.nsuTeal} />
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
              refreshing={(isRefetching && !isFetchingNextPage) || seatRequestsQuery.isFetching}
              onRefresh={handleRefresh}
              colors={[c.nsuTeal]}
            />
          }
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Seat Request Modal (full section -> ITN approval -> auto-enroll) */}
      <Modal
        visible={requestTarget !== null}
        onClose={() => {
          if (!createSeatRequestMutation.isPending) setRequestTarget(null);
        }}
        title="Request Seat (ITN Approval)"
      >
        {requestTarget && (
          <View style={styles.seatRequestModalContent}>
            <View style={styles.seatRequestSummary}>
              <Text style={[styles.seatRequestCourse, Typography.numericBold]}>
                {requestTarget.courseCode} Sec {requestTarget.sectionNo}
              </Text>
              <Text style={styles.seatRequestStatus}>
                Full: {requestTarget.enrolled}/{requestTarget.capacity} • Room max{' '}
                {requestTarget.maxRoomCapacity ?? 55}
              </Text>
            </View>

            <Text style={styles.seatRequestRoutingNote}>
              Sent exclusively to Intisar Tahmid Naheen [ITN] (intisar.naheen@northsouth.edu). On approval,
              capacity expands by 1 seat within the room limit and you are auto-enrolled immediately.
            </Text>

            <Input
              label="Reason for seat request"
              value={requestReason}
              onChangeText={setRequestReason}
              placeholder="Why do you need this full section?"
              multiline
              numberOfLines={3}
              style={styles.seatRequestInput}
            />

            <View style={styles.quickReasonsRow}>
              {QUICK_SEAT_REASONS.map((reason) => (
                <TouchableOpacity
                  key={reason}
                  style={styles.quickReasonChip}
                  onPress={() => setRequestReason(reason)}
                >
                  <Text style={styles.quickReasonText}>{reason}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {requestError && <Text style={styles.seatRequestError}>{requestError}</Text>}

            <View style={styles.seatRequestButtons}>
              <Button
                title="Cancel"
                variant="outline"
                size="sm"
                disabled={createSeatRequestMutation.isPending}
                onPress={() => setRequestTarget(null)}
                style={{ flex: 1 }}
              />
              <Button
                title={createSeatRequestMutation.isPending ? 'Submitting...' : 'Submit to ITN'}
                variant="secondary"
                size="sm"
                loading={createSeatRequestMutation.isPending}
                disabled={createSeatRequestMutation.isPending || requestReason.trim().length < 2}
                onPress={submitSeatRequest}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
      </Modal>

      {/* Filters Modal */}
      <Modal
        visible={showFilters}
        onClose={() => setShowFilters(false)}
        title="Department Filter"
      >
        <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
          {departmentTabs.map((dept) => (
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
                <CheckCircle2 size={20} color={c.nsuTeal} />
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
  isStaged,
  switchTarget,
  isSavingDraft,
  onToggleStage,
  onPress,
  seatRequest,
  onRequestSeat,
  courseState,
  enrolledSectionNo,
}: {
  section: EnrichedSection;
  canEnroll: boolean;
  isStaging: boolean;
  isStaged: boolean;
  switchTarget?: boolean;
  isSavingDraft: boolean;
  onToggleStage: () => void;
  onPress: () => void;
  seatRequest?: SeatRequest;
  onRequestSeat: () => void;
  courseState: CourseColorState;
  enrolledSectionNo?: string;
}) {
  const { colors: c, isDark } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const availableSeats = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  const isFull = availableSeats <= 0;
  const meeting = section.meetings?.[0];
  const department = getDepartmentDisplayName(section.department ?? '');
  const missingPrereqs = section.prerequisiteCodes?.length
    ? `Prereq: ${section.prerequisiteCodes.join(', ')}`
    : null;

  return (
    <Card style={[styles.sectionCard, courseColorStyle(courseState, isDark)]}>
      {/* Header */}
      <View style={styles.sectionHeader}>
        <View style={styles.sectionCodeContainer}>
          <Text style={styles.sectionCourseCode}>{section.courseCode}</Text>
          <Text style={styles.sectionNumber}>Sec {section.sectionNo}</Text>
        </View>
        <View style={styles.sectionBadges}>
          <Badge variant="credit">{credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}</Badge>
          <Badge variant={isFull ? 'error' : 'success'} numeric>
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
              <Clock size={14} color={c.textMuted} />
              <Text style={[styles.detailText, Typography.numeric]}>
                {formatNsuSchedule(
                  meeting.days,
                  formatTimeRange(meeting.startMinutes, meeting.endMinutes)
                )}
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
          <Text style={styles.detailText}>{section.instructor ?? 'TBA'}</Text>
        </View>
        {department.length > 0 && (
          <View style={styles.detailRow}>
            <BookOpen size={14} color={c.textMuted} />
            <Text style={styles.detailText}>{department}</Text>
          </View>
        )}
        {missingPrereqs && (
          <View style={styles.detailRow}>
            <AlertTriangle size={14} color={c.warning} />
            <Text style={[styles.detailText, { color: c.warning }]}>{missingPrereqs}</Text>
          </View>
        )}
      </View>

      {/* Action Button */}
      {canEnroll && (
        <View style={styles.sectionAction}>
          {!isStaging && !enrolledSectionNo && (
            <Button
              title={
                isStaged
                  ? 'Unstage from My Selection'
                  : switchTarget
                    ? `Switch to Sec ${section.sectionNo}`
                    : 'Stage in My Selection'
              }
              variant="outline"
              size="sm"
              disabled={isSavingDraft}
              onPress={onToggleStage}
            />
          )}
          {isStaging ? (
            <Button
              title="Enrolling..."
              variant="secondary"
              disabled
              loading
              size="sm"
            />
          ) : enrolledSectionNo ? (
            <Button
              title={`Enrolled in Sec ${enrolledSectionNo}`}
              variant="outline"
              size="sm"
              disabled
            />
          ) : isFull ? (
            <View style={styles.fullActionContainer}>
              {seatRequest?.status === 'pending' ? (
                <Button
                  title="Pending ITN Approval"
                  variant="outline"
                  disabled
                  size="sm"
                />
              ) : seatRequest?.status === 'approved' ? (
                <Button
                  title="Seat Approved & Enrolled"
                  variant="secondary"
                  disabled
                  size="sm"
                />
              ) : (
                <Button
                  title="Request Seat (ITN Approval)"
                  variant="danger"
                  size="sm"
                  disabled={section.isArchived}
                  onPress={onRequestSeat}
                />
              )}
              {seatRequest?.status === 'rejected' && (
                <Text style={styles.seatRequestRejected}>
                  Previous seat request rejected by ITN
                </Text>
              )}
            </View>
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

const createStyles = (c: ThemeColors) => StyleSheet.create({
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
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    paddingHorizontal: Spacing.md,
    height: 44,
  },
  searchIcon: {
    marginRight: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    color: c.textPrimary,
    paddingVertical: 0,
  },
  filterButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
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
    minHeight: 38,
    paddingHorizontal: Spacing.md,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: c.cardBackground,
    borderWidth: 1,
    borderColor: c.border,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  filterPillActive: {
    backgroundColor: c.nsuNavy,
    borderColor: c.nsuNavy,
  },
  filterPillText: {
    color: c.textSecondary,
    lineHeight: 18,
  },
  filterPillTextActive: {
    color: c.white,
    lineHeight: 18,
  },
  resultsInfo: {
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
  },
  resultsText: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  enrolledStrip: {
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    gap: Spacing.xs,
  },
  enrolledStripLabel: {
    ...Typography.small,
    color: c.nsuTeal,
    fontWeight: '700',
  },
  enrolledChipsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingRight: Spacing.md,
  },
  enrolledChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: c.nsuTeal + '40',
    backgroundColor: c.nsuTeal + '12',
  },
  enrolledChipText: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textPrimary,
  },
  enrolledDropButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: Spacing.xs,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.errorBg,
  },
  enrolledDropText: {
    ...Typography.small,
    color: c.error,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: Spacing.md,
    paddingBottom: 110,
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
    gap: Spacing.xs,
  },
  sectionTitle: {
    ...Typography.body,
    color: c.textPrimary,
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
  sectionAction: {
    marginTop: Spacing.xs,
  },
  fullActionContainer: {
    gap: Spacing.xs,
  },
  seatRequestRejected: {
    ...Typography.small,
    color: c.error,
    textAlign: 'center',
  },
  seatRequestModalContent: {
    gap: Spacing.md,
  },
  seatRequestSummary: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    backgroundColor: c.background,
    borderWidth: 1,
    borderColor: c.border,
    gap: 2,
  },
  seatRequestCourse: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  seatRequestStatus: {
    ...Typography.caption,
    color: c.textSecondary,
  },
  seatRequestRoutingNote: {
    ...Typography.caption,
    color: c.textPrimary,
    backgroundColor: c.warningBg,
    borderRadius: BorderRadius.sm,
    padding: Spacing.sm,
  },
  seatRequestInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  quickReasonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  quickReasonChip: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.background,
  },
  quickReasonText: {
    ...Typography.small,
    color: c.textSecondary,
  },
  seatRequestError: {
    ...Typography.caption,
    color: c.error,
  },
  seatRequestButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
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
    backgroundColor: c.indigoBg,
  },
  modalOptionText: {
    color: c.textPrimary,
  },
  modalOptionTextActive: {
    color: c.indigo,
    fontFamily: 'Inter_600SemiBold',
    fontWeight: '600',
  },
});
