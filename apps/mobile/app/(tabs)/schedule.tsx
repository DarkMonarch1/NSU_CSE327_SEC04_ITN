/**
 * Dual-Algorithm Auto-Advisor & 7-Day Schedule Tab
 * Configure preferences, compare plans, auto-execute registration
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { View, Text, FlatList, ScrollView, Alert, Platform } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { studentApi, formatTimeRange, resolveNsuCredits, calculateEarnedCredits } from '@/lib/api';
import { Colors, Typography, Spacing, BorderRadius } from '@/components/UI';
import {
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
  Header,
} from '@/components/UI';
import {
  CalendarDays,
  Clock,
  Zap,
  Sparkles,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Info,
  Loader2,
  ChevronDown,
  ChevronUp,
  X,
  Settings,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react-native';
import { PREFERRED_DAYS_OPTIONS, TIME_WINDOWS, GRADE_OPTIONS } from '@/constants/api';
import { AutoAdvisorPreferences, GeneratedPlan, EnrichedSection } from '@/types/api';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';

export default function ScheduleScreen() {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  
  const [preferences, setPreferences] = useState<AutoAdvisorPreferences>({
    preferredTimeWindow: '08:00-17:50',
    preferredDays: 'ST',
    preferredFaculty: '',
    targetCredits: 12,
    maxCourses: 5,
  });
  
  const [activePlan, setActivePlan] = useState<'milestone-first' | 'minimize-gaps'>('milestone-first');
  const [showPreferences, setShowPreferences] = useState(false);
  const [showPlanComparison, setShowPlanComparison] = useState(false);
  const [executedSections, setExecutedSections] = useState<EnrichedSection[] | null>(null);
  const [executeError, setExecuteError] = useState<string | null>(null);
  
  // Fetch auto-advice
  const {
    data: adviseData,
    isLoading: isAdvising,
    refetch: refetchAdvise,
    error: adviseError,
  } = useQuery({
    queryKey: ['autoAdvise', preferences],
    queryFn: () => studentApi.getAutoAdvise(preferences),
    enabled: session?.role === 'student',
    staleTime: 1000 * 60 * 5,
  });

  // Execute registration mutation
  const executeMutation = useMutation({
    mutationFn: (sections: EnrichedSection[]) => studentApi.register(sections),
    onSuccess: (receipt: { sections: EnrichedSection[]; totalCredits: number }) => {
      setExecutedSections(receipt.sections);
      setExecuteError(null);
      Alert.alert('Registration Successful', `Enrolled in ${receipt.sections.length} sections (${receipt.totalCredits} credits)`);
      queryClient.invalidateQueries({ queryKey: ['sections'] });
    },
    onError: (error: any) => {
      setExecuteError(error.message ?? 'Registration failed. Please try again.');
    },
  });

  const milestonePlan = adviseData?.plans.find((p: GeneratedPlan) => p.algorithm === 'milestone-first');
  const minimizeGapsPlan = adviseData?.plans.find((p: GeneratedPlan) => p.algorithm === 'minimize-gaps');
  
  const selectedPlan = activePlan === 'milestone-first' ? milestonePlan : minimizeGapsPlan;
  const otherPlan = activePlan === 'milestone-first' ? minimizeGapsPlan : milestonePlan;

  const handleAutoExecute = () => {
    if (!selectedPlan) return;
    executeMutation.mutate(selectedPlan.sections);
  };

  const handlePreferenceChange = <K extends keyof AutoAdvisorPreferences>(key: K, value: AutoAdvisorPreferences[K]) => {
    setPreferences(prev => ({ ...prev, [key]: value }));
  };

  const totalCredits = session?.role === 'student' ? calculateEarnedCredits([]) : 0;

  if (isAdvising && !adviseData) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: Colors.background }}
      keyboardVerticalOffset={0}
    >
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: Spacing.md,
            paddingTop: Spacing.md,
            paddingBottom: Spacing.lg,
          }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            <Header title="Auto-Advisor" rightAction={
              <TouchableOpacity onPress={() => setShowPreferences(true)}>
                <Settings size={24} color={Colors.textPrimary} />
              </TouchableOpacity>
            } />
          </View>

          {/* Preferences Summary */}
          <Card style={styles.preferencesCard}>
            <View style={styles.prefRow}>
              {/* @ts-ignore - string type inference issue with getTimeWindowLabel */}
              <PreferenceChip icon={Clock} label="Time" value={getTimeWindowLabel(preferences.preferredTimeWindow) ?? '08:00-17:50'} />
              {/* @ts-ignore - string type inference issue with getDaysLabel */}
              <PreferenceChip icon={CalendarDays} label="Days" value={getDaysLabel(preferences.preferredDays) ?? 'ST'} />
            </View>
            <View style={styles.prefRow}>
              <PreferenceChip icon={Zap} label="Target" value={`${preferences.targetCredits} Cr`} />
              {preferences.preferredFaculty && (
                <PreferenceChip icon={ShieldCheck} label="Faculty" value={preferences.preferredFaculty ?? ''} />
              )}
            </View>
            <TouchableOpacity
              style={styles.editPreferencesButton}
              onPress={() => setShowPreferences(true)}
            >
              <Text style={styles.editPreferencesText}>Edit Preferences</Text>
              <ChevronDown size={16} color={Colors.nsuTeal} />
            </TouchableOpacity>
          </Card>

          {adviseError && (
            <AlertBanner message={adviseError instanceof Error ? adviseError.message : 'An error occurred'} variant="error" style={{ marginTop: Spacing.md }} />
          )}

          {/* Plan Comparison Toggle */}
          {milestonePlan && minimizeGapsPlan && (
            <Card style={styles.comparisonToggle}>
              <View style={styles.planTabs}>
                <PlanTab
                  title="Plan A: Milestone First"
                  subtitle={`${milestonePlan.sections.length} courses • ${milestonePlan.totalCredits} Cr • ${milestonePlan.coursesUnlocked} unlocks`}
                  active={activePlan === 'milestone-first'}
                  onPress={() => setActivePlan('milestone-first')}
                />
                <PlanTab
                  title="Plan B: Minimize Gaps"
                  subtitle={`${minimizeGapsPlan.sections.length} courses • ${minimizeGapsPlan.totalCredits} Cr • ${minimizeGapsPlan.coursesUnlocked} unlocks`}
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
                    {activePlan === 'milestone-first' ? 'Plan B' : 'Plan A'}
                  </Text>
                  <Text style={styles.otherPlanSubtitle}>
                    {otherPlan.sections.length} courses • {otherPlan.totalCredits} Cr • {otherPlan.coursesUnlocked} unlocks
                  </Text>
                </View>
                <ChevronRight size={20} color={Colors.textMuted} />
              </TouchableOpacity>
            </Card>
          )}

          {/* Execute Button */}
          {selectedPlan && !executedSections && (
            <View style={styles.executeSection}>
              <Button
                title="Auto-Execute Advising"
                variant="secondary"
                size="lg"
                onPress={handleAutoExecute}
                loading={executeMutation.isPending}
                leftIcon={<ShieldCheck size={20} color={Colors.white} />}
                style={{ marginTop: Spacing.md }}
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
              icon={<Sparkles size={48} color={Colors.textMuted} />}
              action={
                <Button title="Generate Plans" onPress={() => refetchAdvise()} />
              }
            />
          )}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

// Helper Components

function PreferenceChip({ icon: Icon, label, value }: { icon: React.ComponentType<any>; label: string; value: string }) {
  return (
    <View style={styles.prefChip}>
      <Icon size={14} color={Colors.nsuTeal} />
      <View style={styles.prefChipText}>
        <Text style={styles.prefChipLabel}>{label}</Text>
        <Text style={styles.prefChipValue}>{value}</Text>
      </View>
    </View>
  );
}

function PlanTab({ title, subtitle, active, onPress }: { title: string; subtitle: string; active: boolean; onPress: () => void }) {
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

function PlanDetailCard({ plan, algorithm }: { plan: GeneratedPlan; algorithm: 'milestone-first' | 'minimize-gaps' }) {
  return (
    <Card style={styles.planDetailCard}>
      <View style={styles.planDetailHeader}>
        <View style={styles.planDetailBadge}>
          <Sparkles size={16} color={Colors.white} />
          <Text style={styles.planDetailBadgeText}>
            {algorithm === 'milestone-first' ? 'Plan A' : 'Plan B'}
          </Text>
        </View>
        <View style={styles.planDetailStats}>
          <StatItem label="Courses" value={plan.sections.length} />
          <StatItem label="Credits" value={`${plan.totalCredits} Cr`} />
          <StatItem label="Unlocks" value={plan.coursesUnlocked} />
          <StatItem label="Score" value={plan.preferenceScore} />
        </View>
      </View>

      <FlatList
        data={plan.sections}
        renderItem={({ item }) => (
          <PlanSectionRow section={item} />
        )}
        keyExtractor={item => item.id}
        ListHeaderComponent={<Divider />}
        showsVerticalScrollIndicator={false}
      />
    </Card>
  );
}

function StatItem({ label, value }: { label: string; value: number | string }) {
  return (
    <View style={styles.statItem}>
      <Text style={styles.statItemValue}>{value}</Text>
      <Text style={styles.statItemLabel}>{label}</Text>
    </View>
  );
}

function PlanSectionRow({ section }: { section: EnrichedSection }) {
  const credits = resolveNsuCredits(section.courseCode, section.credits);
  const meeting = section.meetings?.[0];
  const available = section.availableSeats ?? Math.max(0, section.capacity - section.enrolled);
  
  return (
    <View style={styles.planSectionRow}>
      <View style={styles.planSectionInfo}>
        <View style={styles.planSectionCodeRow}>
          <Text style={styles.planSectionCode}>{section.courseCode}</Text>
          <Text style={styles.planSectionNumber}>Sec {section.sectionNo}</Text>
        </View>
        <Text style={styles.planSectionTitle}>{section.courseTitle ?? section.courseCode}</Text>
        <View style={styles.planSectionMeta}>
          {meeting && (
            <Text style={styles.planSectionMetaText}>
              {meeting.days.join('/')} {formatTimeRange(meeting.startMinutes, meeting.endMinutes)} • {meeting.room}
            </Text>
          )}
          <Text style={styles.planSectionMetaText}>
            {section.instructor} • {available} seats • {credits % 1 === 0 ? `${credits}.0` : credits} Cr
          </Text>
        </View>
      </View>
      <Badge variant="credit">{credits % 1 === 0 ? `${credits}.0 Cr` : `${credits} Cr`}</Badge>
    </View>
  );
}

function ExecutedScheduleView({ sections, onClose }: { sections: EnrichedSection[]; onClose: () => void }) {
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
    return sections.find(sec =>
      sec.meetings?.some(m =>
        m.days.some(d => d.toLowerCase().startsWith(day.toLowerCase().slice(0, 3))) &&
        m.startMinutes === slot.start && m.endMinutes === slot.end
      )
    );
  };

  return (
    <Card style={styles.executedCard}>
      <View style={styles.executedHeader}>
        <View style={styles.executedBadge}>
          <ShieldCheck size={16} color={Colors.white} />
          <Text style={styles.executedBadgeText}>Registered Schedule</Text>
        </View>
        <TouchableOpacity onPress={onClose} style={styles.closeButton}>
          <X size={20} color={Colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Schedule Grid */}
      <View style={styles.scheduleGrid}>
        {/* Time Column Header */}
        <View style={styles.scheduleCellHeader}>Time</View>
        {days.map(day => (
          <View key={day} style={styles.scheduleCellHeader}>
            <Text style={styles.scheduleDayHeader}>{day.slice(0, 3)}</Text>
          </View>
        ))}

        {timeSlots.map(slot => (
          <View key={slot.label} style={styles.scheduleRow}>
            <View style={styles.scheduleTimeCell}>
              <Text style={styles.scheduleTimeText}>{slot.label}</Text>
            </View>
            {days.map(day => {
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
    </Card>
  );
}

// Preferences Modal
function PreferencesModal({ visible, onClose, preferences, onChange }: {
  visible: boolean;
  onClose: () => void;
  preferences: AutoAdvisorPreferences;
  onChange: <K extends keyof AutoAdvisorPreferences>(key: K, value: AutoAdvisorPreferences[K]) => void;
}) {
  if (!visible) return null;

  return (
    <Modal visible={visible} onClose={onClose} title="Advisor Preferences">
      <View style={styles.modalContent}>
        <SectionHeader title="Preferred Time Window" />
        <Select
          label="Time Window"
          value={preferences.preferredTimeWindow ?? '08:00-17:50'}
          onChange={(v: string) => onChange('preferredTimeWindow', v)}
          options={TIME_WINDOWS as any}
        />

        <SectionHeader title="Preferred Days" />
        <Select
          label="Days"
          value={preferences.preferredDays ?? 'ST'}
          onChange={(v: string) => onChange('preferredDays', v)}
          options={PREFERRED_DAYS_OPTIONS as any}
        />

        <SectionHeader title="Preferred Faculty (Optional)" />
        <Input
          label="Faculty Initials"
          value={preferences.preferredFaculty ?? ''}
          onChangeText={(v) => onChange('preferredFaculty', v)}
          placeholder="e.g. NM, ITN, FR"
          autoCapitalize="characters"
        />

        <SectionHeader title="Target Credits" />
        <Input
          label="Target Credits"
          value={String(preferences.targetCredits)}
          onChangeText={(v) => onChange('targetCredits', parseInt(v) || 0)}
          keyboardType="numeric"
          placeholder="12"
        />

        <SectionHeader title="Max Courses" />
        <Input
          label="Max Courses"
          value={String(preferences.maxCourses ?? 5)}
          onChangeText={(v) => onChange('maxCourses', parseInt(v) || 5)}
          keyboardType="numeric"
          placeholder="5"
        />

        <View style={styles.modalActions}>
          <Button variant="outline" onPress={onClose} title="Cancel" />
          <Button onPress={() => { onClose(); }} title="Generate Plans" />
        </View>
      </View>
    </Modal>
  );
}

// Helper functions
function getTimeWindowLabel(value: string): string {
  return TIME_WINDOWS.find(t => t.value === value)?.label ?? value;
}

function getDaysLabel(value: string): string {
  return PREFERRED_DAYS_OPTIONS.find(d => d.value === value)?.label ?? value;
}

const styles = StyleSheet.create({
  header: {
    marginBottom: Spacing.md,
  },
  preferencesCard: {
    marginBottom: Spacing.md,
  },
  prefRow: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginBottom: Spacing.sm,
  },
  prefChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    padding: Spacing.md,
    backgroundColor: Colors.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.nsuTeal + '30',
  },
  prefChipText: { flex: 1 },
  prefChipLabel: {
    ...Typography.small,
    color: Colors.textSecondary,
  },
  prefChipValue: {
    ...Typography.captionBold,
    color: Colors.nsuTeal,
  },
  editPreferencesButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    marginTop: Spacing.sm,
    paddingVertical: Spacing.sm,
  },
  editPreferencesText: {
    ...Typography.captionBold,
    color: Colors.nsuTeal,
  },
  comparisonToggle: {
    marginBottom: Spacing.md,
  },
  planTabs: {
    flexDirection: 'row',
  },
  planTab: {
    flex: 1,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  planTabActive: {
    backgroundColor: Colors.nsuNavy,
    borderColor: Colors.nsuNavy,
  },
  planTabIndicator: {
    height: 3,
    borderRadius: 2,
    marginBottom: Spacing.sm,
    backgroundColor: Colors.nsuTeal,
  },
  planTabContent: { flex: 1 },
  planTabTitle: { color: Colors.textPrimary },
  planTabTitleActive: { color: Colors.white },
  planTabSubtitle: { color: Colors.textMuted, marginTop: 2 },
  planTabSubtitleActive: { color: Colors.textSecondary, marginTop: 2 },
  planDetailCard: {
    marginBottom: Spacing.md,
  },
  planDetailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  planDetailBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    backgroundColor: Colors.nsuNavy,
    borderRadius: BorderRadius.full,
  },
  planDetailBadgeText: {
    ...Typography.captionBold,
    color: Colors.white,
  },
  planDetailStats: {
    flexDirection: 'row',
    gap: Spacing.lg,
  },
  statItem: {
    alignItems: 'center',
  },
  statItemValue: {
    ...Typography.h3,
    color: Colors.textPrimary,
  },
  statItemLabel: {
    ...Typography.small,
    color: Colors.textSecondary,
  },
  planSectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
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
    color: Colors.textPrimary,
  },
  planSectionNumber: {
    ...Typography.caption,
    color: Colors.textSecondary,
  },
  planSectionTitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginBottom: Spacing.xs,
  },
  planSectionMeta: { gap: 2 },
  planSectionMetaText: {
    ...Typography.small,
    color: Colors.textMuted,
  },
  otherPlanCard: {
    marginBottom: Spacing.md,
  },
  otherPlanButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.md,
    backgroundColor: Colors.nsuTeal + '10',
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.nsuTeal + '30',
  },
  otherPlanInfo: { flex: 1 },
  otherPlanLabelA: { color: Colors.nsuTeal },
  otherPlanLabelB: { color: Colors.indigo },
  otherPlanSubtitle: {
    ...Typography.small,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  executeSection: {
    marginTop: Spacing.md,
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
    backgroundColor: Colors.success,
    borderRadius: BorderRadius.full,
  },
  executedBadgeText: {
    ...Typography.captionBold,
    color: Colors.white,
  },
  closeButton: { padding: Spacing.xs },
  scheduleGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  scheduleCellHeader: {
    width: 50,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.nsuNavy,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.white,
  },
  scheduleDayHeader: {
    ...Typography.captionBold,
    color: Colors.white,
  },
  scheduleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  scheduleTimeCell: {
    width: 50,
    height: 60,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.nsuNavy + '20',
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
  },
  scheduleTimeText: {
    ...Typography.small,
    color: Colors.textSecondary,
  },
  scheduleCell: {
    flex: 1,
    minWidth: 0,
    height: 60,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.xs,
  },
  scheduleSection: {
    flex: 1,
    backgroundColor: Colors.nsuTeal + '20',
    borderRadius: BorderRadius.sm,
    padding: Spacing.xs,
    justifyContent: 'center',
  },
  scheduleSectionCode: {
    ...Typography.smallBold,
    color: Colors.nsuTeal,
    textAlign: 'center',
  },
  scheduleSectionNumber: {
    ...Typography.small,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  scheduleEmpty: { flex: 1 },
  modalContent: { gap: Spacing.md },
  modalActions: {
    flexDirection: 'row',
    gap: Spacing.md,
    marginTop: Spacing.md,
  },
});

import { StyleSheet, KeyboardAvoidingView, SafeAreaView, TouchableOpacity } from 'react-native';