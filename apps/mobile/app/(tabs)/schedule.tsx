import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Dual-Algorithm Auto-Advisor & 7-Day Schedule Tab
 * Configure preferences, compare plans, auto-execute registration
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  ScrollView,
  Alert,
  Platform,
  StyleSheet,
  KeyboardAvoidingView,
  TouchableOpacity,
  Share,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { useAuth } from '@/hooks/useAuth';
import { useLocalSearchParams } from 'expo-router';
import { ScheduleBuilder } from '@/components/ScheduleBuilder';
import {
  studentApi,
  formatTimeRange,
  resolveNsuCredits,
  resolveBillableCredits,
  NSU_FIXED_SEMESTER_FEES,
  resolveTuitionRatePerCredit,
  formatBdt,
} from '@/lib/api';
import {
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Button,
  Badge,
  Divider,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
  Modal,
  Input,
  Select,
} from '@/components/UI';
import {
  CalendarDays,
  Clock,
  Zap,
  Sparkles,
  X,
  Settings,
  ShieldCheck,
  ChevronRight,
  SlidersHorizontal,
  Trash2,
  BookX,
  Printer,
  Share2,
} from 'lucide-react-native';
import { CURRENT_TERM, PREFERRED_DAYS_OPTIONS, TIME_WINDOWS } from '@/constants/api';
import {
  ApiCourse,
  AutoAdvisorPreferences,
  GeneratedPlan,
  EnrichedSection,
  PreferredDaysOption,
  TimeWindowOption,
  RegistrationReceipt,
} from '@/types/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { formatNsuSchedule, formatNsuDays, nsuDayCodes } from '@/lib/schedule';
import { addMobileNotification } from '@/lib/notifications';

const THEORY_LAB_PAIRS: Readonly<Record<string, string>> = {
  'CSE 115': 'CSE 115L', 'CSE 215': 'CSE 215L', 'CSE 225': 'CSE 225L',
  'CSE 231': 'CSE 231L', 'CSE 311': 'CSE 311L', 'CSE 331': 'CSE 331L',
  'PHY 107': 'PHY 107L', 'PHY 108': 'PHY 108L', 'CHE 101': 'CHE 101L',
  'BIO 103': 'BIO 103L', 'EEE 141': 'EEE 141L', 'EEE 211': 'EEE 211L',
  'EEE 241': 'EEE 241L', 'EEE 311': 'EEE 311L', 'EEE 342': 'EEE 342L',
  'EEE 362': 'EEE 362L',
};

interface SlipLine {
  id: string;
  courseCode: string;
  courseTitle: string;
  sectionNo: string;
  faculty: string;
  room: string;
  days: string;
  time: string;
  credits: number;
}

export default function ScheduleScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session, updateProfile } = useAuth();
  const routeParams = useLocalSearchParams<{ slip?: string }>();
  const queryClient = useQueryClient();
  const [targetSemestersLeft, setTargetSemestersLeft] = useState(
    session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4
  );
  const [savingTarget, setSavingTarget] = useState(false);
  const maxCredits = session?.maxCredits ?? 14;
  const capDescription = session?.customMaxCredits != null
    ? `At your ${maxCredits}-credit Admin-set cap...`
    : maxCredits >= 18
      ? `At your ${maxCredits}-credit senior cap (100+ credits)...`
      : maxCredits >= 16
        ? `At your ${maxCredits}-credit merit cap (CGPA ≥ 3.50)...`
        : `At your ${maxCredits}-credit semester cap...`;
  const recommendedCreditsPerSemester = Math.min(
    maxCredits,
    Math.max(
      9,
      Math.ceil((session?.remainingCredits ?? 0) /
        Math.max(1, session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4))
    )
  );
  const [preferences, setPreferences] = useState<AutoAdvisorPreferences>({
    timeWindow: 'Any',
    preferredDays: 'Any',
    preferredFacultyInitials: [],
    targetCredits: Math.min(maxCredits, 15),
    targetSemestersLeft: session?.targetSemestersLeft ?? session?.defaultSemestersLeft ?? 4,
    weightPrereq: 40,
    weightGaps: 30,
    weightPreference: 30,
  });

  const [activePlan, setActivePlan] = useState<'milestone-first' | 'minimize-gaps'>('milestone-first');
  const [showPreferences, setShowPreferences] = useState(false);
  const [executedSections, setExecutedSections] = useState<EnrichedSection[] | null>(null);
  const [executeError, setExecuteError] = useState<string | null>(null);
  const [lastReceipt, setLastReceipt] = useState<RegistrationReceipt | null>(null);
  const [showSlip, setShowSlip] = useState(false);

  useEffect(() => {
    if (routeParams.slip === '1') setShowSlip(true);
  }, [routeParams.slip]);

  const isStudent = session?.role === 'student';

  useEffect(() => {
    const savedTarget = session?.targetSemestersLeft ?? session?.defaultSemestersLeft;
    if (savedTarget !== undefined) setTargetSemestersLeft(savedTarget);
  }, [session?.targetSemestersLeft, session?.defaultSemestersLeft]);

  useEffect(() => {
    const targetCredits = Math.min(
      maxCredits,
      recommendedCreditsPerSemester <= 9
        ? 9
        : recommendedCreditsPerSemester <= 12
          ? 12
          : recommendedCreditsPerSemester <= 15
            ? 15
            : 18
    );
    setPreferences((previous) => ({
      ...previous,
      targetSemestersLeft,
      targetCredits
    }));
  }, [recommendedCreditsPerSemester, maxCredits]);

  const saveGraduationTarget = async () => {
    if (!session?.studentId) return;
    setSavingTarget(true);
    try {
      await updateProfile(
        session.studentId,
        session.name ?? session.email.split('@')[0],
        targetSemestersLeft
      );
    } catch (error) {
      Alert.alert(
        'Could Not Save Target',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setSavingTarget(false);
    }
  };

  // Always pass the resolved programCode (CSE for IDs ending in 42) so the
  // advisor scopes recommendations to the student's degree curriculum.
  const advisePreferences = React.useMemo<AutoAdvisorPreferences>(
    () => ({
      ...preferences,
      programCode: session?.programCode,
    }),
    [preferences, session?.programCode]
  );

  // Fetch auto-advice
  const {
    data: adviseData,
    isLoading: isAdvising,
    refetch: refetchAdvise,
    error: adviseError,
  } = useQuery({
    queryKey: ['autoAdvise', session?.studentId, advisePreferences],
    queryFn: () => studentApi.getAutoAdvise(advisePreferences),
    enabled: isStudent,
    staleTime: 1000 * 60 * 5,
  });

  // Current enrollments (for drop / un-enroll)
  const { data: enrollmentsData } = useQuery({
    queryKey: ['enrollments', session?.studentId],
    queryFn: () => studentApi.getEnrollments(),
    enabled: isStudent,
  });
  const enrolledSections = enrollmentsData?.sections ?? [];
  const draftPlanQuery = useQuery({
    queryKey: ['draftPlan', session?.studentId],
    queryFn: studentApi.getDraftPlan,
    enabled: isStudent,
    staleTime: 0,
    refetchInterval: 5000,
  });
  const draftSectionIds = draftPlanQuery.data?.sectionIds ?? [];
  const draftSections = draftPlanQuery.data?.sections ?? [];
  const draftCredits = draftSections.reduce(
    (sum, section) => sum + resolveNsuCredits(section.courseCode, section.credits),
    0
  );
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

  /** Un-staging either half of a same-section theory/lab pair removes both. */
  const unstageDraftSection = (sectionId: string) => {
    const removeIds = new Set<string>([sectionId]);
    const target = draftSections.find((entry) => entry.id === sectionId);
    if (target) {
      const targetCode = target.courseCode.trim().toUpperCase();
      const theoryCode = targetCode.endsWith('L') ? targetCode.slice(0, -1) : targetCode;
      const labCode = THEORY_LAB_PAIRS[theoryCode];
      if (labCode) {
        const counterpartCode = targetCode === theoryCode ? labCode : theoryCode;
        const counterpart = draftSections.find(
          (entry) =>
            entry.courseCode.trim().toUpperCase() === counterpartCode &&
            entry.sectionNo.trim() === target.sectionNo.trim()
        );
        if (counterpart) removeIds.add(counterpart.id);
      }
    }
    saveDraftPlanMutation.mutate(draftSectionIds.filter((id) => !removeIds.has(id)));
  };

  // Drop / un-enroll mutation
  const dropMutation = useMutation({
    mutationFn: (section: EnrichedSection) => studentApi.dropSection(section.id),
    onSuccess: (receipt, section) => {
      setExecutedSections(receipt.sections);
      setExecuteError(null);
      if (session?.email) {
        void addMobileNotification(session.email, {
          title: `${section.courseCode} removed`,
          message: `${section.courseCode} Sec ${section.sectionNo} was removed from your schedule.`,
          type: 'removed',
          removedSectionId: section.id,
          termCode: section.termCode,
        }).catch((error) => console.error('Could not save drop notification:', error));
      }
      Alert.alert(
        'Course Dropped',
        `${receipt.transactionId}\nDropped ${receipt.droppedSectionIds.length} section(s). Remaining load: ${receipt.totalCredits} credits.`
      );
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['autoAdvise'] });
    },
    onError: (error: any) => {
      Alert.alert('Drop Failed', error?.message ?? 'Could not drop this course. Please try again.');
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

  // Execute registration mutation
  const executeMutation = useMutation({
    mutationFn: (sections: EnrichedSection[]) => {
      if (!session?.studentId) {
        throw new Error('Student ID is required to register.');
      }
      return studentApi.register({
        studentId: session.studentId,
        termCode: CURRENT_TERM,
        sectionIds: sections.map((s) => s.id),
      });
    },
    onSuccess: (receipt) => {
      setExecutedSections(receipt.sections);
      setLastReceipt(receipt);
      setExecuteError(null);
      if (session?.email) {
        void addMobileNotification(session.email, {
          title: 'Schedule registered',
          message: `${receipt.sections.length} section(s) and ${receipt.totalCredits} credits were registered.`,
          type: 'success',
        }).catch((error) => console.error('Could not save registration notification:', error));
      }
      Alert.alert(
        'Registration Successful',
        `${receipt.transactionId}\nEnrolled in ${receipt.sections.length} section(s) (${receipt.totalCredits} credits)`
      );
      queryClient.invalidateQueries({ queryKey: ['sections'] });
      queryClient.invalidateQueries({ queryKey: ['enrollments'] });
    },
    onError: (error: any) => {
      setExecuteError(error.message ?? 'Registration failed. Please try again.');
    },
  });

  if (!isStudent) {
    return (
      <Screen>
        <EmptyState
          title="Student Advising Only"
          subtitle="Auto-Advisor generates personalized schedules when signed in with a student account."
          icon={<Sparkles size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  const milestonePlan = adviseData?.plans.find((p) => p.algorithm === 'milestone-first');
  const minimizeGapsPlan = adviseData?.plans.find((p) => p.algorithm === 'minimize-gaps');

  const selectedPlan = activePlan === 'milestone-first' ? milestonePlan : minimizeGapsPlan;
  const otherPlan = activePlan === 'milestone-first' ? minimizeGapsPlan : milestonePlan;

  const handleAutoExecute = () => {
    if (!selectedPlan || selectedPlan.sections.length === 0) return;
    executeMutation.mutate(selectedPlan.sections);
  };

  if (isAdvising && !adviseData) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  const facultyLabel = preferences.preferredFacultyInitials.join(', ');

  const toSlipLine = (section: EnrichedSection): SlipLine => {
    const meeting = section.meetings?.[0];
    return {
      id: section.id,
      courseCode: section.courseCode,
      courseTitle: section.courseTitle ?? section.courseCode,
      sectionNo: section.sectionNo,
      faculty: section.instructor || 'TBA',
      room: meeting?.room || 'TBA',
      days: meeting ? formatNsuDays(meeting.days) : 'TBA',
      time: meeting
        ? formatTimeRange(meeting.startMinutes, meeting.endMinutes)
        : 'TBA',
      credits: resolveNsuCredits(section.courseCode, section.credits),
    };
  };

  const adviceSlipLines: SlipLine[] = draftSections.map((section) => ({
    id: section.id,
    courseCode: section.courseCode,
    courseTitle: section.course?.title ?? section.courseCode,
    sectionNo: section.sectionNo,
    faculty: section.section?.instructor || 'TBA',
    room: section.section?.meetings?.[0]?.room || 'TBA',
    days: section.section?.meetings?.[0]
      ? formatNsuDays(section.section.meetings[0].days)
      : 'TBA',
    time: section.section?.meetings?.[0]
      ? formatTimeRange(
          section.section.meetings[0].startMinutes,
          section.section.meetings[0].endMinutes
        )
      : 'TBA',
    credits: resolveNsuCredits(
      section.courseCode,
      section.course?.credits ?? section.credits
    ),
  }));
  const executedSlipLines: SlipLine[] = (executedSections ?? []).map(toSlipLine);
  const enrolledSlipLines: SlipLine[] = enrolledSections.map(toSlipLine);
  const slipLines = executedSections
    ? executedSlipLines
    : adviceSlipLines.length > 0
      ? adviceSlipLines
      : enrolledSlipLines;
  const slipAcademicCredits = Number(
    slipLines
      .reduce((sum, line) => sum + line.credits, 0)
      .toFixed(2)
  );
  const slipBillableCredits = Number(
    slipLines
      .reduce((sum, line) => sum + resolveBillableCredits(line.credits), 0)
      .toFixed(2)
  );
  const slipRatePerCredit =
    lastReceipt?.tuition?.ratePerCredit ??
    session?.tuitionRatePerCredit ??
    resolveTuitionRatePerCredit(session?.studentId);
  const slipTuitionSubtotal = Math.round(slipBillableCredits * slipRatePerCredit * 100) / 100;
  const slipFixedFees = NSU_FIXED_SEMESTER_FEES;
  const slipFixedFeeSubtotal = slipFixedFees.subtotal;
  const slipGrandTotal = Math.round((slipTuitionSubtotal + slipFixedFeeSubtotal) * 100) / 100;
  const slipTransactionId =
    lastReceipt?.transactionId ?? `#RDS-TXN-271-${session?.studentId ?? 'NSU'}`;
  const slipBatchLabel = session?.batchLabel
    ? `${session.batchLabel}${session.academicSystemLabel ? ` • ${session.academicSystemLabel}` : ''}`
    : `Batch ${session?.batchCode ?? (session?.studentId ?? '').slice(0, 3)}${session?.academicSystemLabel ? ` • ${session.academicSystemLabel}` : ''}`;
  const slipProgramLabel = session?.programName ?? session?.programCode ?? 'Unset (invalid NSU Student ID)';
  const slipText = [
    'SMARTADVISOR NSU — ADVISED SLIP & FEE SUMMARY',
    `Student Name: ${session?.name ?? 'NSU Student'}`,
    `10-Digit NSU ID: ${session?.studentId ?? '—'}`,
    `Batch: ${slipBatchLabel}`,
    `Program: ${slipProgramLabel}`,
    'Term: Spring 2027 • Term 271',
    `Transaction Receipt: ${slipTransactionId}`,
    '',
    'COURSES',
    ...(slipLines.length === 0
      ? ['No advised courses.']
      : slipLines.map(
          (line) =>
            `${line.courseCode} Sec ${line.sectionNo} — ${line.courseTitle}\n  ${line.faculty} • ${line.room || 'TBA'} • ${line.days} • ${line.time} • ${line.credits.toFixed(1)} Cr${line.credits === 0 ? ' (Billed as 1.0 Cr Lab)*' : ''}`
        )),
    '',
    'FEE BREAKDOWN',
    `Academic Credits: ${slipAcademicCredits.toFixed(1)} Cr`,
    `Billable Credits: ${slipBillableCredits.toFixed(1)} Cr × ${formatBdt(slipRatePerCredit)} = ${formatBdt(slipTuitionSubtotal)}`,
    'MANDATORY FIXED SEMESTER FEES',
    `Computer Lab Fee: ${formatBdt(slipFixedFees.computerLabFee)}`,
    `Library Fee: ${formatBdt(slipFixedFees.libraryFee)}`,
    `Student Activity Fee: ${formatBdt(slipFixedFees.studentActivityFee)}`,
    `Fixed Semester Fee Subtotal: ${formatBdt(slipFixedFeeSubtotal)}`,
    `TOTAL SEMESTER PAYABLE: ${formatBdt(slipGrandTotal)}`,
    `* 0.0 Cr labs stay 0.0 academic credit but are billed as 1.0 Cr lab for tuition. Per-credit rate for Batch ${(session?.studentId ?? session?.batchCode ?? '').slice(0, 3) || '—'}: ${formatBdt(slipRatePerCredit)} (${slipRatePerCredit < 8000 ? 'batch < 253' : 'batch >= 253'}).`,
  ].join('\n');

  const handleShareSlip = async () => {
    try {
      await Share.share({
        title: 'Advised Slip & Fee Summary',
        message: slipText,
      });
    } catch (error) {
      Alert.alert(
        'Could Not Share Slip',
        error instanceof Error ? error.message : 'Please try again.'
      );
    }
  };

  const slipHtml = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>SmartAdvisor Advising Slip - Term 271</title>
    <style>
      * { box-sizing: border-box; }
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #0f172a; margin: 0; padding: 28px; }
      .brand { background: #0f2942; color: #ffffff; padding: 18px 22px; border-radius: 12px; margin-bottom: 18px; }
      .brand h1 { margin: 0; font-size: 22px; letter-spacing: -0.3px; }
      .brand p { margin: 4px 0 0; font-size: 11px; color: #99f6e4; text-transform: uppercase; letter-spacing: 0.8px; }
      .teal-bar { height: 4px; background: #009688; border-radius: 4px; margin-top: 10px; }
      .grid { display: flex; flex-wrap: wrap; gap: 10px; margin-bottom: 18px; }
      .detail { width: 31%; border: 1px solid #e2e8f0; background: #f8fafc; border-radius: 8px; padding: 10px 12px; }
      .detail .label { font-size: 9px; color: #64748b; text-transform: uppercase; letter-spacing: 0.6px; font-weight: 700; }
      .detail .value { font-size: 12px; font-weight: 700; margin-top: 3px; }
      h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.6px; color: #0f2942; margin: 18px 0 8px; }
      table { width: 100%; border-collapse: collapse; font-size: 11px; }
      th { background: #f1f5f9; color: #334155; text-align: left; padding: 8px 7px; font-size: 9px; text-transform: uppercase; letter-spacing: 0.4px; border-bottom: 1px solid #cbd5e1; }
      td { padding: 8px 7px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
      .mono { font-family: 'Courier New', monospace; font-variant-numeric: tabular-nums; }
      .right { text-align: right; }
      .fee-box { border: 1px solid #a7f3d0; background: #ecfdf5; border-radius: 10px; padding: 14px 16px; margin-top: 18px; }
      .fee-box h3 { margin: 0 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.6px; color: #065f46; }
      .fee-row { display: flex; justify-content: space-between; font-size: 11px; padding: 3px 0; color: #064e3b; }
      .fee-row.strong { font-weight: 700; }
      .fee-row.grand { font-size: 14px; font-weight: 800; border-top: 1px solid #6ee7b7; margin-top: 6px; padding-top: 8px; color: #022c22; }
      .note { font-size: 10px; color: #475569; margin-top: 10px; line-height: 1.5; }
      .footer { margin-top: 22px; border-top: 1px solid #e2e8f0; padding-top: 10px; font-size: 9px; color: #94a3b8; text-align: center; }
    </style>
  </head>
  <body>
    <div class="brand">
      <h1>SmartAdvisor NSU</h1>
      <p>Advised Slip &amp; Fee Summary | Spring 2027 (Term 271)</p>
      <div class="teal-bar"></div>
    </div>
    <div class="grid">
      <div class="detail"><div class="label">Student Name</div><div class="value">${escapeHtml(session?.name ?? 'NSU Student')}</div></div>
      <div class="detail"><div class="label">10-Digit NSU ID</div><div class="value mono">${escapeHtml(session?.studentId ?? '-')}</div></div>
      <div class="detail"><div class="label">Batch</div><div class="value">${escapeHtml(slipBatchLabel)}</div></div>
      <div class="detail"><div class="label">Program</div><div class="value">${escapeHtml(slipProgramLabel)}</div></div>
      <div class="detail"><div class="label">Term</div><div class="value">Spring 2027 - Term 271</div></div>
      <div class="detail"><div class="label">Transaction Receipt</div><div class="value mono">${escapeHtml(slipTransactionId)}</div></div>
    </div>
    <h2>Advised Courses (${slipLines.length})</h2>
    <table>
      <thead>
        <tr>
          <th>Code</th>
          <th>Title</th>
          <th>Sec</th>
          <th>Faculty</th>
          <th>Room</th>
          <th>Days</th>
          <th>Time</th>
          <th class="right">Credits</th>
        </tr>
      </thead>
      <tbody>
        ${
          slipLines.length === 0
            ? '<tr><td colspan="8" style="text-align:center;color:#94a3b8;padding:16px;">No advised courses.</td></tr>'
            : slipLines
                .map(
                  (line) => `<tr>
            <td class="mono"><strong>${escapeHtml(line.courseCode)}</strong></td>
            <td>${escapeHtml(line.courseTitle)}</td>
            <td class="mono">${escapeHtml(line.sectionNo)}</td>
            <td>${escapeHtml(line.faculty)}</td>
            <td class="mono">${escapeHtml(line.room || 'TBA')}</td>
            <td class="mono">${escapeHtml(line.days)}</td>
            <td class="mono">${escapeHtml(line.time)}</td>
            <td class="mono right"><strong>${line.credits.toFixed(1)}</strong>${
              line.credits === 0
                ? '<br /><span style="font-size:8px;color:#b45309;">Billed as 1.0 Cr Lab*</span>'
                : ''
            }</td>
          </tr>`
                )
                .join('')
        }
      </tbody>
    </table>
    <div class="fee-box">
      <h3>Fee Breakdown</h3>
      <div class="fee-row"><span>Academic Credits (toward degree &amp; cap)</span><span class="mono"><strong>${slipAcademicCredits.toFixed(1)} Cr</strong></span></div>
      <div class="fee-row strong"><span>Billable Credits x ${formatBdt(slipRatePerCredit)} (${slipRatePerCredit < 8000 ? 'batch &lt; 253' : 'batch &gt;= 253'})</span><span class="mono">${slipBillableCredits.toFixed(1)} Cr = ${formatBdt(slipTuitionSubtotal)}</span></div>
      <h3 style="margin-top:10px;">Mandatory Fixed Semester Fees</h3>
      <div class="fee-row"><span>Computer Lab Fee</span><span class="mono">${formatBdt(slipFixedFees.computerLabFee)}</span></div>
      <div class="fee-row"><span>Library Fee</span><span class="mono">${formatBdt(slipFixedFees.libraryFee)}</span></div>
      <div class="fee-row"><span>Student Activity Fee</span><span class="mono">${formatBdt(slipFixedFees.studentActivityFee)}</span></div>
      <div class="fee-row strong"><span>Fixed Semester Fee Subtotal</span><span class="mono">${formatBdt(slipFixedFeeSubtotal)}</span></div>
      <div class="fee-row grand"><span>Grand Total Payable</span><span class="mono">${formatBdt(slipGrandTotal)}</span></div>
      <div class="note">
        * 0.0 Cr labs stay 0.0 academic credit but are billed as 1.0 Cr lab for tuition.
        Per-credit tuition: ${formatBdt(slipRatePerCredit)} (batch &lt; 253: 6,500 BDT; batch &gt;= 253: 8,000 BDT).
        Mandatory fixed semester fees: 3,500 + 2,500 + 3,500 = 9,500 BDT.
      </div>
    </div>
    <div class="footer">Generated by SmartAdvisor NSU | Course CSE 327 Sec 04 | Supervised by Intisar Tahmid Naheen [ITN]</div>
  </body>
</html>`;

  const handleDownloadSlipPdf = async () => {
    try {
      const { uri } = await Print.printToFileAsync({ html: slipHtml });
      const sharingAvailable = await Sharing.isAvailableAsync();
      if (sharingAvailable) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: 'SmartAdvisor Advising Slip & Fee Summary',
          UTI: 'com.adobe.pdf',
        });
        return;
      }
      await Share.share({
        title: 'Advised Slip & Fee Summary',
        message: slipText,
      });
    } catch (error) {
      try {
        await Share.share({
          title: 'Advised Slip & Fee Summary',
          message: slipText,
        });
      } catch {
        Alert.alert(
          'Could Not Export PDF',
          error instanceof Error ? error.message : 'Please try again.'
        );
      }
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: c.background }}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={{ flex: 1 }} edges={['left', 'right']}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.md,
            paddingBottom: 110,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <AlertBanner
            message={`${capDescription} Auto-Advisor targets can be selected up to ${maxCredits} credits.`}
            variant="info"
            style={{ marginBottom: Spacing.md }}
          />
          {session?.batchCode && session.academicSystem && (
            <Card style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodyBold, color: c.textPrimary }}>
                Batch {session.batchCode} ({session.batchTerm} {Number(session.batchCode.slice(0, 2)) + 2000}) •{' '}
                {session.academicSystemLabel ?? session.academicSystem} • {session.programYears ?? 4}-Year{' '}
                {session.programCode === 'PHARM' || session.programCode === 'PHR' ? 'B.Pharm' : session.programCode === 'ARCH' ? 'B.Arch' : session.programCode}{' '}
                ({session.standardTotalSemesters} Semesters)
              </Text>
              <Text style={{ ...Typography.caption, color: c.textSecondary, marginTop: Spacing.xs }}>
                Default {session.defaultSemestersLeft} semesters left • about{' '}
                {recommendedCreditsPerSemester} Cr/sem (max {maxCredits})
              </Text>
              <Select
                label="Target semesters to graduate"
                value={String(targetSemestersLeft)}
                onChange={(value) => setTargetSemestersLeft(Number(value))}
                options={Array.from({ length: 15 }, (_, index) => {
                  const value = String(index + 1);
                  return { value, label: value };
                })}
              />
              <Button
                title={savingTarget ? 'Saving...' : 'Save Graduation Target'}
                variant="secondary"
                size="sm"
                loading={savingTarget}
                disabled={savingTarget}
                onPress={() => void saveGraduationTarget()}
              />
            </Card>
          )}

          <TouchableOpacity
            style={[styles.slipButton, slipLines.length === 0 && { opacity: 0.55 }]}
            disabled={slipLines.length === 0}
            onPress={() => setShowSlip(true)}
            activeOpacity={0.85}
            accessibilityLabel="Download / Print Advised Slip & Fee Summary"
          >
            <Printer size={16} color={c.nsuNavy} />
            <Text style={styles.slipButtonText}>
              Download / Print Advised Slip &amp; Fee Summary
            </Text>
          </TouchableOpacity>

          <ScheduleBuilder />

          {/* Enrolled Courses with Drop / Un-Enroll */}
          {enrolledSections.length > 0 && (
            <Card style={styles.enrolledCard}>
              <SectionHeader
                title="My Enrolled Courses"
                subtitle={`${enrolledSections.length} section(s) • ${enrollmentsData?.totalCredits ?? 0} credits`}
                action={<BookX size={20} color={c.nsuNavy} />}
              />
              {enrolledSections.map((section) => (
                <View key={section.id} style={styles.enrolledRow}>
                  <View style={styles.enrolledInfo}>
                    <Text style={styles.enrolledCode}>
                      {section.courseCode} <Text style={styles.enrolledSectionNo}>Sec {section.sectionNo}</Text>
                    </Text>
                    <Text style={styles.enrolledTitle}>
                      {section.courseTitle ?? section.courseCode}
                    </Text>
                    {section.meetings?.[0] && (
                      <Text style={styles.enrolledMeta}>
                        {formatNsuSchedule(
                          section.meetings[0].days,
                          formatTimeRange(section.meetings[0].startMinutes, section.meetings[0].endMinutes)
                        )}
                      </Text>
                    )}
                  </View>
                  <TouchableOpacity
                    style={styles.dropButton}
                    disabled={dropMutation.isPending}
                    onPress={() => confirmDrop(section)}
                    accessibilityLabel={`Drop ${section.courseCode}`}
                  >
                    <Trash2 size={14} color={c.error} />
                    <Text style={styles.dropButtonText}>Drop</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </Card>
          )}

          <Card style={styles.preferencesCard}>
            <SectionHeader
              title="My Selection"
              subtitle={`${draftSectionIds.length} staged section(s)`}
              action={
                <Text style={[Typography.numeric, { color: c.nsuTeal, fontWeight: '700' }]}>
                  {draftCredits.toFixed(1)} / {maxCredits}.0 CR
                </Text>
              }
            />
            {draftSections.map((section) => (
              <View key={section.id} style={styles.enrolledRow}>
                <Text style={styles.enrolledCode}>
                  {section.courseCode} <Text style={styles.enrolledSectionNo}>Sec {section.sectionNo}</Text>
                </Text>
                <TouchableOpacity
                  style={styles.dropButton}
                  disabled={saveDraftPlanMutation.isPending}
                  onPress={() => unstageDraftSection(section.id)}
                  accessibilityLabel={`Unstage ${section.courseCode}`}
                >
                  <Trash2 size={14} color={c.error} />
                  <Text style={styles.dropButtonText}>Unstage</Text>
                </TouchableOpacity>
              </View>
            ))}
          </Card>

          {/* Preferences Summary */}
          <Card style={styles.preferencesCard}>
            <SectionHeader
              title="Advising Preferences"
              subtitle="Tune time, days, faculty, and credit cap"
              action={
                <TouchableOpacity
                  onPress={() => setShowPreferences(true)}
                  style={styles.settingsButton}
                  accessibilityLabel="Edit Advisor Preferences"
                >
                  <Settings size={20} color={c.nsuNavy} />
                </TouchableOpacity>
              }
            />
            <View style={styles.prefRow}>
              <PreferenceChip icon={Clock} label="Time" value={getTimeWindowLabel(preferences.timeWindow)} />
              <PreferenceChip icon={CalendarDays} label="Days" value={getDaysLabel(preferences.preferredDays)} />
            </View>
            <View style={styles.prefRow}>
              <PreferenceChip icon={Zap} label="Target" value={`${preferences.targetCredits} / ${maxCredits} Cr`} />
              {facultyLabel.length > 0 && (
                <PreferenceChip icon={ShieldCheck} label="Faculty" value={facultyLabel} />
              )}
            </View>
            <TouchableOpacity
              style={styles.editPreferencesButton}
              onPress={() => setShowPreferences(true)}
            >
              <SlidersHorizontal size={16} color={c.nsuTeal} />
              <Text style={styles.editPreferencesText}>Edit Preferences</Text>
            </TouchableOpacity>
          </Card>

          {adviseError && (
            <AlertBanner
              message={adviseError instanceof Error ? adviseError.message : 'Failed to generate plans'}
              variant="error"
              style={{ marginBottom: Spacing.md }}
            />
          )}

          {/* Plan Comparison Toggle */}
          {milestonePlan && minimizeGapsPlan && (
            <Card style={styles.comparisonToggle}>
              <View style={styles.planTabs}>
                <PlanTab
                  title="Plan A: Milestone First"
                  subtitle={`${milestonePlan.sections.length} courses • ${milestonePlan.totalCredits} Cr • ${milestonePlan.coursesUnlocked.length} unlocks`}
                  active={activePlan === 'milestone-first'}
                  onPress={() => setActivePlan('milestone-first')}
                />
                <PlanTab
                  title="Plan B: Minimize Gaps"
                  subtitle={`${minimizeGapsPlan.sections.length} courses • ${minimizeGapsPlan.totalCredits} Cr • ${minimizeGapsPlan.totalIdleGapMinutes}m gap`}
                  active={activePlan === 'minimize-gaps'}
                  onPress={() => setActivePlan('minimize-gaps')}
                />
              </View>
            </Card>
          )}

          {/* Selected Plan Details */}
          {selectedPlan && (
            <PlanDetailCard plan={selectedPlan} algorithm={activePlan} />
          )}

          {/* Other Plan Summary */}
          {otherPlan && (
            <Card style={styles.otherPlanCard}>
              <TouchableOpacity
                style={styles.otherPlanButton}
                onPress={() => setActivePlan(activePlan === 'milestone-first' ? 'minimize-gaps' : 'milestone-first')}
              >
                <View style={styles.otherPlanInfo}>
                  <Text style={[
                    Typography.captionBold,
                    activePlan === 'milestone-first' ? styles.otherPlanLabelB : styles.otherPlanLabelA,
                  ]}>
                    Switch to {activePlan === 'milestone-first' ? 'Plan B: Minimize Gaps' : 'Plan A: Milestone First'}
                  </Text>
                  <Text style={styles.otherPlanSubtitle}>
                    {otherPlan.sections.length} courses • {otherPlan.totalCredits} Cr • {otherPlan.coursesUnlocked.length} unlocks • {otherPlan.totalIdleGapMinutes}m gap
                  </Text>
                </View>
                <ChevronRight size={20} color={c.textMuted} />
              </TouchableOpacity>
            </Card>
          )}

          {/* Execute Button */}
          {selectedPlan && selectedPlan.sections.length > 0 && !executedSections && (
            <View style={styles.executeSection}>
              <Button
                title="Auto-Execute Advising"
                variant="secondary"
                size="lg"
                onPress={handleAutoExecute}
                loading={executeMutation.isPending}
                leftIcon={<ShieldCheck size={20} color={c.white} />}
                style={{ marginTop: Spacing.sm }}
              />
              {executeError && (
                <AlertBanner message={executeError} variant="error" style={{ marginTop: Spacing.md }} />
              )}
            </View>
          )}

          {/* Executed Schedule */}
          {executedSections && (
            <ExecutedScheduleView sections={executedSections} onClose={() => setExecutedSections(null)} />
          )}

          {/* Empty State */}
          {!adviseData && !isAdvising && (
            <EmptyState
              title="No Plans Generated"
              subtitle="Adjust your preferences and tap Generate to see course recommendations"
              icon={<Sparkles size={48} color={c.textMuted} />}
              action={
                <Button title="Generate Plans" onPress={() => refetchAdvise()} />
              }
            />
          )}
        </ScrollView>

        <PreferencesModal
          visible={showPreferences}
          onClose={() => setShowPreferences(false)}
          preferences={preferences}
          maxCredits={maxCredits}
          onApply={(next) => {
            setPreferences(next);
            setExecutedSections(null);
            setShowPreferences(false);
          }}
        />

        <Modal
          visible={showSlip}
          onClose={() => setShowSlip(false)}
          title="Advised Slip & Fee Summary"
        >
          <ScrollView showsVerticalScrollIndicator={false}>
            <Card style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodyBold, color: c.textPrimary, marginBottom: Spacing.sm }}>
                Student &amp; Term Details
              </Text>
              <SlipDetailRow label="Student Name" value={session?.name ?? 'NSU Student'} />
              <SlipDetailRow label="10-Digit NSU ID" value={session?.studentId ?? '—'} />
              <SlipDetailRow label="Batch" value={slipBatchLabel} />
              <SlipDetailRow label="Program" value={slipProgramLabel} />
              <SlipDetailRow label="Term" value="Spring 2027 • Term 271" />
              <SlipDetailRow label="Transaction Receipt" value={slipTransactionId} last />
            </Card>

            <Card style={{ marginBottom: Spacing.md }}>
              <Text style={{ ...Typography.bodyBold, color: c.textPrimary, marginBottom: Spacing.sm }}>
                Advised Courses ({slipLines.length})
              </Text>
              {slipLines.length === 0 ? (
                <Text style={{ ...Typography.caption, color: c.textMuted }}>
                  No advised courses yet. Stage or register sections first.
                </Text>
              ) : (
                slipLines.map((line) => (
                  <View key={line.id} style={styles.slipCourseRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.slipCourseCode}>
                        {line.courseCode} • Sec {line.sectionNo}
                      </Text>
                      <Text style={styles.slipCourseTitle}>{line.courseTitle}</Text>
                      <Text style={styles.slipCourseMeta}>
                        {line.faculty} • {line.room || 'TBA'}
                      </Text>
                      <Text style={styles.slipCourseMeta}>
                        {line.days} • {line.time}
                      </Text>
                    </View>
                    <View style={styles.slipCourseCreditsWrap}>
                      <Text style={styles.slipCourseCredits}>{line.credits.toFixed(1)} Cr</Text>
                      {line.credits === 0 && (
                        <Text style={styles.slipCourseBillable}>Billed as 1.0 Cr Lab*</Text>
                      )}
                    </View>
                  </View>
                ))
              )}
            </Card>

            <Card style={{ marginBottom: Spacing.md, borderColor: c.success + '55', backgroundColor: c.successBg }}>
              <Text style={{ ...Typography.bodyBold, color: c.success, marginBottom: Spacing.xs }}>
                Fee Breakdown
              </Text>
              <SlipFeeRow
                label="Academic Credits (toward degree & cap)"
                value={`${slipAcademicCredits.toFixed(1)} Cr`}
              />
              <SlipFeeRow
                label={`Billable Credits × ${formatBdt(slipRatePerCredit)}`}
                value={`${slipBillableCredits.toFixed(1)} Cr = ${formatBdt(slipTuitionSubtotal)}`}
                strong
              />
              <View style={styles.slipFeeDivider} />
              <Text style={styles.slipFeeSectionTitle}>Mandatory Fixed Semester Fees</Text>
              <SlipFeeRow label="Computer Lab Fee" value={formatBdt(slipFixedFees.computerLabFee)} />
              <SlipFeeRow label="Library Fee" value={formatBdt(slipFixedFees.libraryFee)} />
              <SlipFeeRow
                label="Student Activity Fee"
                value={formatBdt(slipFixedFees.studentActivityFee)}
              />
              <SlipFeeRow
                label="Fixed Semester Fee Subtotal"
                value={formatBdt(slipFixedFeeSubtotal)}
                strong
              />
              <View style={styles.slipFeeDivider} />
              <SlipFeeRow
                label="Total Semester Payable (Grand Total)"
                value={formatBdt(slipGrandTotal)}
                strong
                emphasize
              />
              <Text style={{ ...Typography.small, color: c.success, marginTop: Spacing.xs }}>
                * 0.0 Cr labs stay 0.0 academic credit but are billed as 1.0 Cr lab for tuition.
                Per-credit rate: {formatBdt(slipRatePerCredit)} (
                {slipRatePerCredit < 8000 ? 'batch < 253' : 'batch >= 253'}). Fixed Semester Fees:
                3,500 + 2,500 + 3,500 = 9,500 BDT.
              </Text>
            </Card>

            <View style={{ flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm }}>
              <Button
                title="Download PDF"
                variant="secondary"
                onPress={() => void handleDownloadSlipPdf()}
                leftIcon={<Printer size={16} color="#FFFFFF" />}
                style={{ flex: 1 }}
              />
              <Button
                title="Share Text"
                variant="outline"
                onPress={() => void handleShareSlip()}
                leftIcon={<Share2 size={16} color={c.nsuNavy} />}
                style={{ flex: 1 }}
              />
            </View>
            <Button
              title="Close"
              variant="outline"
              onPress={() => setShowSlip(false)}
              style={{ marginBottom: Spacing.md }}
            />
          </ScrollView>
        </Modal>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

function SlipDetailRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        gap: Spacing.sm,
        paddingVertical: 6,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.border,
      }}
    >
      <Text style={{ ...Typography.caption, color: c.textSecondary }}>{label}</Text>
      <Text
        style={{
          ...Typography.captionBold,
          color: c.textPrimary,
          flexShrink: 1,
          textAlign: 'right',
        }}
      >
        {value}
      </Text>
    </View>
  );
}

function SlipFeeRow({
  label,
  value,
  strong = false,
  emphasize = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  emphasize?: boolean;
}) {
  const { colors: c } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: Spacing.sm,
        paddingVertical: 4,
      }}
    >
      <Text
        style={{
          ...(strong ? Typography.captionBold : Typography.caption),
          color: strong ? c.success : c.textSecondary,
          flex: 1,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          ...(emphasize
            ? { ...Typography.bodyBold, ...Typography.numericBold }
            : strong
              ? Typography.captionBold
              : Typography.caption),
          ...Typography.numeric,
          color: strong ? c.success : c.textPrimary,
          textAlign: 'right',
          flexShrink: 1,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

// Helper Components

function PreferenceChip({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<any>;
  label: string;
  value: string;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <View style={styles.prefChip}>
      <Icon size={14} color={c.nsuTeal} />
      <View style={styles.prefChipText}>
        <Text style={styles.prefChipLabel}>{label}</Text>
        <Text style={styles.prefChipValue} numberOfLines={1}>{value}</Text>
      </View>
    </View>
  );
}

function PlanTab({
  title,
  subtitle,
  active,
  onPress,
}: {
  title: string;
  subtitle: string;
  active: boolean;
  onPress: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <TouchableOpacity
      style={[
        styles.planTab,
        active && styles.planTabActive,
      ]}
      onPress={onPress}
    >
      <View style={styles.planTabIndicator} />
      <View style={styles.planTabContent}>
        <Text style={[
          Typography.captionBold,
          active ? styles.planTabTitleActive : styles.planTabTitle,
        ]}>
          {title}
        </Text>
        <Text style={[
          Typography.small,
          active ? styles.planTabSubtitleActive : styles.planTabSubtitle,
        ]}>
          {subtitle}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

function PlanDetailCard({
  plan,
  algorithm,
}: {
  plan: GeneratedPlan;
  algorithm: 'milestone-first' | 'minimize-gaps';
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const courseMap = new Map<string, ApiCourse>();
  for (const course of plan.courses) {
    courseMap.set(course.code, course);
  }

  return (
    <Card style={styles.planDetailCard}>
      <View style={styles.planDetailHeader}>
        <View style={styles.planDetailBadge}>
          <Sparkles size={16} color={c.white} />
          <Text style={styles.planDetailBadgeText}>
            {algorithm === 'milestone-first' ? 'Plan A' : 'Plan B'}
          </Text>
        </View>
        <View style={styles.planDetailStats}>
          <StatItem label="Courses" value={plan.sections.length} />
          <StatItem label="Credits" value={`${plan.totalCredits} Cr`} />
          <StatItem label="Unlocks" value={plan.coursesUnlocked.length} />
          <StatItem label="Gap" value={`${plan.totalIdleGapMinutes}m`} />
          <StatItem label="Score" value={plan.preferenceScore} />
        </View>
      </View>

      <Divider />

      {plan.sections.length === 0 ? (
        <EmptyState
          title="No Eligible Sections"
          subtitle="Try relaxing your time window or days filter, or verify completed courses in Transcript."
        />
      ) : (
        plan.sections.map((section) => (
          <PlanSectionRow
            key={section.id}
            section={section}
            course={courseMap.get(section.courseCode)}
          />
        ))
      )}

      {plan.coursesUnlocked.length > 0 && (
        <View style={styles.unlockedContainer}>
          <Text style={styles.unlockedTitle}>Downstream Courses Unlocked</Text>
          <View style={styles.unlockedBadges}>
            {plan.coursesUnlocked.map((code) => (
              <Badge key={code} variant="info">
                {code}
              </Badge>
            ))}
          </View>
        </View>
      )}
    </Card>
  );
}

function StatItem({ label, value }: { label: string; value: number | string }) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <View style={styles.statItem}>
      <Text style={styles.statItemValue}>{value}</Text>
      <Text style={styles.statItemLabel}>{label}</Text>
    </View>
  );
}

function PlanSectionRow({
  section,
  course,
}: {
  section: EnrichedSection;
  course?: ApiCourse;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const credits = resolveNsuCredits(section.courseCode, course?.credits ?? section.credits);
  const meeting = section.meetings?.[0];
  const available = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);

  return (
    <View style={styles.planSectionRow}>
      <View style={styles.planSectionInfo}>
        <View style={styles.planSectionCodeRow}>
          <Text style={styles.planSectionCode}>{section.courseCode}</Text>
          <Text style={styles.planSectionNumber}>Sec {section.sectionNo}</Text>
        </View>
        <Text style={styles.planSectionTitle}>{course?.title ?? section.courseTitle ?? section.courseCode}</Text>
        <View style={styles.planSectionMeta}>
          {meeting && (
            <Text style={[styles.planSectionMetaText, Typography.numeric]}>
              {formatNsuSchedule(
                meeting.days,
                formatTimeRange(meeting.startMinutes, meeting.endMinutes)
              )} • {meeting.room}
            </Text>
          )}
          <Text style={[styles.planSectionMetaText, Typography.numeric]}>
            {section.instructor} • {available} seats • {credits % 1 === 0 ? `${credits}.0` : credits} Cr
          </Text>
        </View>
      </View>
      <Badge variant="credit">{credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}</Badge>
    </View>
  );
}

function ExecutedScheduleView({
  sections,
  onClose,
}: {
  sections: EnrichedSection[];
  onClose: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const timeSlots = [
    { label: '08:00-09:30', start: 480, end: 570 },
    { label: '09:40-11:10', start: 580, end: 670 },
    { label: '11:20-12:50', start: 680, end: 770 },
    { label: '13:00-14:30', start: 780, end: 870 },
    { label: '14:40-16:10', start: 880, end: 970 },
    { label: '16:20-17:50', start: 980, end: 1070 },
  ];

  const getSectionForSlot = (day: string, slot: { start: number; end: number }) => {
    const dayCode = nsuDayCodes(day === 'Thursday' ? 'Thu' : day === 'Saturday' ? 'Sat' : day)
      .values()
      .next().value;
    return sections.find((sec) =>
      sec.meetings?.some(
        (m) =>
          Boolean(dayCode && nsuDayCodes(m.days).has(dayCode)) &&
          m.startMinutes === slot.start &&
          m.endMinutes === slot.end
      )
    );
  };

  return (
    <Card style={styles.executedCard}>
      <View style={styles.executedHeader}>
        <View style={styles.executedBadge}>
          <ShieldCheck size={16} color={c.white} />
          <Text style={styles.executedBadgeText}>Registered Schedule</Text>
        </View>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <X size={20} color={c.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Horizontally scrollable 7-day grid */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={styles.scheduleRow}>
            <View style={styles.scheduleCellHeader}>
              <Text style={styles.scheduleDayHeader}>Time</Text>
            </View>
            {days.map((day) => (
              <View key={day} style={styles.scheduleDayCellHeader}>
                <Text style={styles.scheduleDayHeader}>{day.slice(0, 3)}</Text>
              </View>
            ))}
          </View>

          {timeSlots.map((slot) => (
            <View key={slot.label} style={styles.scheduleRow}>
              <View style={styles.scheduleTimeCell}>
                <Text style={styles.scheduleTimeText}>{slot.label}</Text>
              </View>
              {days.map((day) => {
                const section = getSectionForSlot(day, slot);
                return (
                  <View key={day} style={styles.scheduleCell}>
                    {section ? (
                      <View style={styles.scheduleSection}>
                        <Text style={styles.scheduleSectionCode}>{section.courseCode}</Text>
                        <Text style={styles.scheduleSectionNumber}>Sec {section.sectionNo}</Text>
                      </View>
                    ) : (
                      <View style={styles.scheduleEmpty} />
                    )}
                  </View>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </Card>
  );
}

// Preferences Modal
function PreferencesModal({
  visible,
  onClose,
  preferences,
  maxCredits,
  onApply,
}: {
  visible: boolean;
  onClose: () => void;
  preferences: AutoAdvisorPreferences;
  maxCredits: number;
  onApply: (next: AutoAdvisorPreferences) => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const [draft, setDraft] = useState<AutoAdvisorPreferences>(preferences);
  const [facultyText, setFacultyText] = useState(preferences.preferredFacultyInitials.join(', '));
  const [targetCreditsText, setTargetCreditsText] = useState(String(preferences.targetCredits));
  const [weightPrereqText, setWeightPrereqText] = useState(String(preferences.weightPrereq));
  const [weightGapsText, setWeightGapsText] = useState(String(preferences.weightGaps));
  const [weightPrefText, setWeightPrefText] = useState(String(preferences.weightPreference));

  useEffect(() => {
    if (visible) {
      setDraft(preferences);
      setFacultyText(preferences.preferredFacultyInitials.join(', '));
      setTargetCreditsText(String(preferences.targetCredits));
      setWeightPrereqText(String(preferences.weightPrereq));
      setWeightGapsText(String(preferences.weightGaps));
      setWeightPrefText(String(preferences.weightPreference));
    }
  }, [visible, preferences]);

  const handleApply = () => {
    const initials = facultyText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    const parsedCredits = parseInt(targetCreditsText, 10);
    const targetCredits = Number.isFinite(parsedCredits)
      ? Math.max(1, Math.min(maxCredits, parsedCredits))
      : Math.min(maxCredits, 15);
    const clampWeight = (raw: string, fallback: number) => {
      const n = parseInt(raw, 10);
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
    };

    onApply({
      ...draft,
      preferredFacultyInitials: initials,
      targetCredits,
      weightPrereq: clampWeight(weightPrereqText, 40),
      weightGaps: clampWeight(weightGapsText, 30),
      weightPreference: clampWeight(weightPrefText, 30),
    });
  };

  return (
    <Modal visible={visible} onClose={onClose} title="Advisor Preferences">
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Select
          label="Preferred Time Window"
          value={draft.timeWindow}
          onChange={(v) => setDraft((prev) => ({ ...prev, timeWindow: v as TimeWindowOption }))}
          options={TIME_WINDOWS}
        />

        <Select
          label="Preferred Days"
          value={draft.preferredDays}
          onChange={(v) => setDraft((prev) => ({ ...prev, preferredDays: v as PreferredDaysOption }))}
          options={PREFERRED_DAYS_OPTIONS}
        />

        <Input
          label="Preferred Faculty Initials (Optional)"
          value={facultyText}
          onChangeText={setFacultyText}
          placeholder="e.g. ITN, NvA, AWKM"
          autoCapitalize="characters"
        />

        <Input
          label={`Target Credits (1 to ${maxCredits})`}
          value={targetCreditsText}
          onChangeText={(v) => setTargetCreditsText(v.replace(/\D/g, ''))}
          keyboardType="numeric"
          placeholder="15"
        />

        <View style={styles.creditPillsRow}>
          {Array.from(new Set([9, 12, 15, 18].filter((credits) => credits <= maxCredits).concat(maxCredits))).map((credits) => {
            const active = Number(targetCreditsText) === credits;
            return (
              <TouchableOpacity
                key={credits}
                style={[styles.creditPill, active && styles.creditPillActive]}
                onPress={() => setTargetCreditsText(String(credits))}
              >
                <Text style={[styles.creditPillText, active && styles.creditPillTextActive]}>
                  {credits} Credits
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.weightsRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Prereq Wt"
              value={weightPrereqText}
              onChangeText={(v) => setWeightPrereqText(v.replace(/\D/g, ''))}
              keyboardType="numeric"
              placeholder="40"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Gap Wt"
              value={weightGapsText}
              onChangeText={(v) => setWeightGapsText(v.replace(/\D/g, ''))}
              keyboardType="numeric"
              placeholder="30"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="Pref Wt"
              value={weightPrefText}
              onChangeText={(v) => setWeightPrefText(v.replace(/\D/g, ''))}
              keyboardType="numeric"
              placeholder="30"
            />
          </View>
        </View>

        <View style={styles.modalActions}>
          <Button variant="outline" onPress={onClose} title="Cancel" style={{ flex: 1 }} />
          <Button onPress={handleApply} title="Generate Plans" style={{ flex: 1 }} />
        </View>
      </ScrollView>
    </Modal>
  );
}

// Helper functions
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function getTimeWindowLabel(value: TimeWindowOption): string {
  return TIME_WINDOWS.find((t) => t.value === value)?.label ?? value;
}

function getDaysLabel(value: PreferredDaysOption): string {
  return PREFERRED_DAYS_OPTIONS.find((d) => d.value === value)?.label ?? value;
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  slipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
    marginBottom: Spacing.md,
  },
  slipButtonText: {
    ...Typography.captionBold,
    color: c.nsuNavy,
    flexShrink: 1,
  },
  slipCourseRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  slipCourseCode: {
    ...Typography.captionBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  slipCourseTitle: {
    ...Typography.small,
    color: c.textSecondary,
    marginTop: 2,
  },
  slipCourseMeta: {
    ...Typography.small,
    color: c.textMuted,
    marginTop: 1,
  },
  slipCourseCreditsWrap: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: 110,
  },
  slipCourseCredits: {
    ...Typography.captionBold,
    ...Typography.numericBold,
    color: c.indigo,
  },
  slipCourseBillable: {
    ...Typography.small,
    color: c.warning,
    fontSize: 9,
    marginTop: 2,
    textAlign: 'right',
  },
  slipFeeDivider: {
    height: 1,
    backgroundColor: c.success + '33',
    marginVertical: Spacing.xs,
  },
  slipFeeSectionTitle: {
    ...Typography.smallBold,
    color: c.success,
    textTransform: 'uppercase',
    marginVertical: Spacing.xs,
  },
  enrolledCard: {
    marginBottom: Spacing.md,
  },
  enrolledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  enrolledInfo: { flex: 1 },
  enrolledCode: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  enrolledSectionNo: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  enrolledTitle: {
    ...Typography.caption,
    color: c.textSecondary,
    marginTop: 2,
  },
  enrolledMeta: {
    ...Typography.small,
    ...Typography.numeric,
    color: c.textMuted,
    marginTop: 2,
  },
  dropButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.error + '60',
    backgroundColor: c.error + '12',
  },
  dropButtonText: {
    ...Typography.captionBold,
    color: c.error,
  },
  creditPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  creditPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.cardBackground,
  },
  creditPillActive: {
    backgroundColor: c.nsuNavy,
    borderColor: c.nsuNavy,
  },
  creditPillText: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  creditPillTextActive: {
    color: c.white,
    fontWeight: '700',
  },
  preferencesCard: {
    marginBottom: Spacing.md,
  },
  settingsButton: {
    padding: Spacing.xs,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.background,
  },
  prefRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  prefChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.sm,
    backgroundColor: c.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.nsuTeal + '30',
  },
  prefChipText: { flex: 1 },
  prefChipLabel: {
    ...Typography.small,
    color: c.textSecondary,
  },
  prefChipValue: {
    ...Typography.captionBold,
    color: c.nsuTeal,
  },
  editPreferencesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.xs,
    paddingVertical: Spacing.sm,
  },
  editPreferencesText: {
    ...Typography.captionBold,
    color: c.nsuTeal,
  },
  comparisonToggle: {
    marginBottom: Spacing.md,
  },
  planTabs: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  planTab: {
    flex: 1,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
  },
  planTabActive: {
    backgroundColor: c.nsuNavy,
    borderColor: c.nsuNavy,
  },
  planTabIndicator: {
    height: 3,
    borderRadius: 2,
    marginBottom: Spacing.sm,
    backgroundColor: c.nsuTeal,
  },
  planTabContent: { flex: 1 },
  planTabTitle: { color: c.textPrimary },
  planTabTitleActive: { color: '#FFFFFF' },
  planTabSubtitle: { color: c.textMuted, marginTop: 2 },
  planTabSubtitleActive: { color: 'rgba(248, 250, 252, 0.78)', marginTop: 2 },
  planDetailCard: {
    marginBottom: Spacing.md,
  },
  planDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  planDetailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    backgroundColor: c.nsuNavy,
    borderRadius: BorderRadius.full,
  },
  planDetailBadgeText: {
    ...Typography.captionBold,
    color: c.white,
  },
  planDetailStats: {
    flexDirection: 'row',
    gap: Spacing.md,
  },
  statItem: {
    alignItems: 'center',
  },
  statItemValue: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  statItemLabel: {
    ...Typography.small,
    color: c.textSecondary,
  },
  planSectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    gap: Spacing.sm,
  },
  planSectionInfo: { flex: 1 },
  planSectionCodeRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  planSectionCode: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
  },
  planSectionNumber: {
    ...Typography.caption,
    ...Typography.numeric,
    color: c.textSecondary,
  },
  planSectionTitle: {
    ...Typography.caption,
    color: c.textSecondary,
    marginBottom: Spacing.xs,
  },
  planSectionMeta: { gap: 2 },
  planSectionMetaText: {
    ...Typography.small,
    ...Typography.numeric,
    color: c.textMuted,
  },
  unlockedContainer: {
    marginTop: Spacing.md,
    paddingTop: Spacing.sm,
  },
  unlockedTitle: {
    ...Typography.captionBold,
    color: c.textSecondary,
    marginBottom: Spacing.xs,
  },
  unlockedBadges: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.xs,
  },
  otherPlanCard: {
    marginBottom: Spacing.md,
  },
  otherPlanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    backgroundColor: c.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.nsuTeal + '30',
  },
  otherPlanInfo: { flex: 1 },
  otherPlanLabelA: { color: c.nsuTeal },
  otherPlanLabelB: { color: c.indigo },
  otherPlanSubtitle: {
    ...Typography.small,
    color: c.textSecondary,
    marginTop: 2,
  },
  executeSection: {
    marginTop: Spacing.xs,
  },
  executedCard: {
    marginTop: Spacing.md,
  },
  executedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  executedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    backgroundColor: c.success,
    borderRadius: BorderRadius.full,
  },
  executedBadgeText: {
    ...Typography.captionBold,
    color: c.white,
  },
  closeButton: { padding: Spacing.xs },
  scheduleRow: {
    flexDirection: 'row',
  },
  scheduleCellHeader: {
    width: 78,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.nsuNavy,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.white,
  },
  scheduleDayCellHeader: {
    width: 82,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.nsuNavy,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.white,
  },
  scheduleDayHeader: {
    ...Typography.captionBold,
    color: c.white,
  },
  scheduleTimeCell: {
    width: 78,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.nsuNavy + '15',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 2,
  },
  scheduleTimeText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    color: c.textSecondary,
    textAlign: 'center',
  },
  scheduleCell: {
    width: 82,
    height: 56,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: c.border,
    padding: Spacing.xs,
  },
  scheduleSection: {
    flex: 1,
    backgroundColor: c.nsuTeal + '20',
    borderRadius: BorderRadius.sm,
    padding: 2,
    justifyContent: 'center',
  },
  scheduleSectionCode: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
    color: c.nsuTeal,
    textAlign: 'center',
  },
  scheduleSectionNumber: {
    fontFamily: 'Inter_500Medium',
    fontSize: 10,
    fontVariant: ['tabular-nums'],
    color: c.textSecondary,
    textAlign: 'center',
  },
  scheduleEmpty: { flex: 1 },
  weightsRow: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.sm,
  },
});
