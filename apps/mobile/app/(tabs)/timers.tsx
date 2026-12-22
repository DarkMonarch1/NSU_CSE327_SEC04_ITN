import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Admin Student Timers Tab
 * Per-student advising schedule, timer reset, and custom credit-limit override.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  TouchableOpacity,
  Alert,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/api';
import {
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Button,
  Input,
  Badge,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
} from '@/components/UI';
import {
  Timer,
  Clock,
  RotateCcw,
  Save,
  ShieldAlert,
  RefreshCw,
  SlidersHorizontal,
  UserCheck,
} from 'lucide-react-native';
import type {
  AdminAdvisingWindow,
  AdminDatabaseTable,
  AdminStudentAdvisingWindow,
} from '@/types/api';

const FALLBACK_DURATION = 30;

function toLocalDateTime(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function statusVariant(
  status: AdminStudentAdvisingWindow['status']
): 'success' | 'warning' | 'error' {
  if (status === 'Active') return 'success';
  if (status === 'Scheduled') return 'warning';
  return 'error';
}

export default function StudentTimersScreen() {
  const { colors: c } = useTheme();
  const styles = useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const isAdmin = session?.role === 'admin';

  const [globalWindow, setGlobalWindow] = useState<AdminAdvisingWindow | null>(null);
  const [globalDuration, setGlobalDuration] = useState(String(FALLBACK_DURATION));
  const [globalLoading, setGlobalLoading] = useState(false);
  const [globalSaving, setGlobalSaving] = useState(false);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  const [students, setStudents] = useState<AdminStudentAdvisingWindow[]>([]);
  const [studentsLoading, setStudentsLoading] = useState(false);
  const [studentsError, setStudentsError] = useState<string | null>(null);
  const [timerDrafts, setTimerDrafts] = useState<
    Record<string, { startsAt: string; duration: string }>
  >({});
  const [savingEmail, setSavingEmail] = useState<string | null>(null);
  const [studentNotice, setStudentNotice] = useState<string | null>(null);

  const [userRows, setUserRows] = useState<Record<string, unknown>[]>([]);
  const [creditDrafts, setCreditDrafts] = useState<Record<string, string>>({});
  const [savingCreditsEmail, setSavingCreditsEmail] = useState<string | null>(null);

  const loadGlobalWindow = async () => {
    if (!session?.token) return;
    setGlobalLoading(true);
    setGlobalNotice(null);
    try {
      const settings = await adminApi.getAdvisingWindow();
      setGlobalWindow(settings);
      setGlobalDuration(String(settings.durationMinutes));
    } catch (error) {
      setGlobalNotice(
        error instanceof Error ? error.message : 'Could not load advising window.'
      );
    } finally {
      setGlobalLoading(false);
    }
  };

  const loadStudents = async () => {
    if (!session?.token) return;
    setStudentsLoading(true);
    setStudentsError(null);
    try {
      const { students: rows } = await adminApi.getStudentAdvisingWindows();
      setStudents(rows);
      setTimerDrafts((previous) => {
        const next = { ...previous };
        for (const student of rows) {
          if (!next[student.email]) {
            next[student.email] = {
              startsAt: toLocalDateTime(student.advisingStartsAt),
              duration: String(student.advisingDurationMinutes),
            };
          }
        }
        return next;
      });
    } catch (error) {
      setStudentsError(
        error instanceof Error ? error.message : 'Could not load student advising windows.'
      );
    } finally {
      setStudentsLoading(false);
    }
  };

  const loadUsers = async () => {
    if (!session?.token) return;
    try {
      const { rows } = await adminApi.getTable('users');
      setUserRows(rows);
      setCreditDrafts((previous) => {
        const next = { ...previous };
        for (const row of rows) {
          const email = String(row.email ?? '').toLowerCase();
          if (!email || next[email] !== undefined) continue;
          next[email] = row.customMaxCredits != null ? String(row.customMaxCredits) : '';
        }
        return next;
      });
    } catch {
      // Credit override still works after the next refresh; keep timers usable.
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    void loadGlobalWindow();
    void loadStudents();
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, session?.token]);

  const saveGlobalDuration = async () => {
    if (!session?.token) return;
    const duration = Number(globalDuration);
    if (!Number.isInteger(duration) || duration < 1 || duration > 1440) {
      setGlobalNotice('Enter a whole number from 1 to 1440 minutes.');
      return;
    }
    setGlobalSaving(true);
    setGlobalNotice(null);
    try {
      const saved = await adminApi.updateAdvisingWindow(duration);
      setGlobalWindow(saved);
      setGlobalDuration(String(saved.durationMinutes));
      setGlobalNotice(`Default advising window updated to ${saved.durationMinutes} minutes.`);
    } catch (error) {
      setGlobalNotice(
        error instanceof Error ? error.message : 'Could not update advising window.'
      );
    } finally {
      setGlobalSaving(false);
    }
  };

  const saveStudentTimer = async (
    student: AdminStudentAdvisingWindow,
    resetNow: boolean
  ) => {
    if (!session?.token) return;
    const draft = timerDrafts[student.email];
    const duration = Number(draft?.duration ?? student.advisingDurationMinutes);
    if (!Number.isInteger(duration) || duration < 15 || duration > 180) {
      setStudentNotice('Student timer duration must be a whole number from 15 to 180 minutes.');
      return;
    }
    let startsAtIso: string | null = null;
    if (draft?.startsAt?.trim()) {
      const parsed = new Date(draft.startsAt.trim());
      if (Number.isNaN(parsed.getTime())) {
        setStudentNotice('Enter the start time as YYYY-MM-DDTHH:mm, or leave it blank.');
        return;
      }
      startsAtIso = parsed.toISOString();
    }
    setSavingEmail(student.email);
    setStudentNotice(null);
    try {
      const updated = await adminApi.updateStudentAdvisingWindow(student.email, {
        advisingStartsAt: startsAtIso,
        advisingDurationMinutes: duration,
        resetNow,
      });
      setStudents((previous) =>
        previous.map((entry) => (entry.email === student.email ? { ...entry, ...updated } : entry))
      );
      setTimerDrafts((previous) => ({
        ...previous,
        [student.email]: {
          startsAt: toLocalDateTime(updated.advisingStartsAt),
          duration: String(updated.advisingDurationMinutes),
        },
      }));
      setStudentNotice(
        resetNow
          ? `Timer reset for ${student.email} (${updated.advisingDurationMinutes} min).`
          : `Advising window scheduled for ${student.email}.`
      );
    } catch (error) {
      setStudentNotice(
        error instanceof Error ? error.message : `Could not update ${student.email}.`
      );
    } finally {
      setSavingEmail(null);
    }
  };

  const saveCreditLimit = async (email: string) => {
    if (!session?.token) return;
    const normalized = email.toLowerCase();
    const user = userRows.find(
      (row) => String(row.email ?? '').toLowerCase() === normalized
    );
    if (!user) {
      Alert.alert(
        'User Record Not Found',
        `No database user row matches ${email}. Refresh and try again.`
      );
      return;
    }
    const raw = (creditDrafts[normalized] ?? '').trim();
    let customMaxCredits: number | null = null;
    if (raw.length > 0) {
      const value = Number(raw);
      if (!Number.isInteger(value) || value <= 0) {
        Alert.alert('Invalid Credit Limit', 'Enter a positive whole number, or leave blank to reset.');
        return;
      }
      customMaxCredits = value;
    }
    const userId = String(user.id ?? '');
    if (!userId) return;
    setSavingCreditsEmail(normalized);
    try {
      const { row } = await adminApi.patchTableRecord(
        'users' as AdminDatabaseTable,
        userId,
        { customMaxCredits }
      );
      setUserRows((previous) =>
        previous.map((entry) => (String(entry.id) === userId ? row : entry))
      );
      setCreditDrafts((previous) => ({
        ...previous,
        [normalized]: row.customMaxCredits != null ? String(row.customMaxCredits) : '',
      }));
      Alert.alert(
        'Credit Limit Updated',
        customMaxCredits == null
          ? `${email} now uses the default standing-based credit cap.`
          : `${email} capped at ${customMaxCredits} credits per semester.`
      );
    } catch (error) {
      Alert.alert(
        'Could Not Update Credit Limit',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setSavingCreditsEmail(null);
    }
  };

  if (!isAdmin) {
    return (
      <Screen>
        <EmptyState
          title="Admin Access Only"
          subtitle="Student advising timers and credit-limit overrides are managed by the Registrar Admin."
          icon={<ShieldAlert size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <Card style={{ marginBottom: Spacing.md }}>
        <SectionHeader
          title="Global Advising Window"
          subtitle="Default timer shown to students when they open the Auto-Advisor"
          action={<Timer size={22} color={c.nsuTeal} />}
        />
        {globalLoading && !globalWindow ? (
          <LoadingSpinner size="small" />
        ) : (
          <>
            <Input
              label="Default window duration (minutes, 1–1440)"
              value={globalDuration}
              onChangeText={setGlobalDuration}
              keyboardType="numeric"
              placeholder="30"
            />
            <Button
              title="Save Global Window"
              variant="primary"
              size="sm"
              loading={globalSaving}
              disabled={globalSaving}
              onPress={() => void saveGlobalDuration()}
              leftIcon={<Save size={15} color="#FFFFFF" />}
            />
            {globalWindow?.updatedAt && (
              <Text style={{ ...Typography.small, color: c.textMuted, marginTop: Spacing.xs }}>
                Last updated {new Date(globalWindow.updatedAt).toLocaleString()}
              </Text>
            )}
          </>
        )}
        {globalNotice && (
          <AlertBanner
            variant={globalNotice.toLowerCase().includes('updated') ? 'success' : 'warning'}
            message={globalNotice}
            style={{ marginTop: Spacing.sm }}
          />
        )}
      </Card>

      <Card style={{ marginBottom: Spacing.md }}>
        <SectionHeader
          title="Per-Student Advising Schedule"
          subtitle={`${students.length} student record(s) • timer reset & credit cap`}
          action={
            <TouchableOpacity
              onPress={() => {
                void loadStudents();
                void loadUsers();
              }}
              style={styles.refreshButton}
              accessibilityLabel="Refresh student timers"
            >
              {studentsLoading ? (
                <ActivityIndicator size="small" color={c.nsuTeal} />
              ) : (
                <RefreshCw size={16} color={c.nsuTeal} />
              )}
            </TouchableOpacity>
          }
        />
        <Text style={{ ...Typography.small, color: c.textSecondary }}>
          Set a student&apos;s advising start time as{' '}
          <Text style={{ ...Typography.smallBold, color: c.textPrimary }}>YYYY-MM-DDTHH:mm</Text>{' '}
          (local), choose the timer length, then save. Saving always resets the timer now.
        </Text>
        {studentNotice && (
          <AlertBanner
            variant={
              studentNotice.toLowerCase().includes('could not') ? 'error' : 'success'
            }
            message={studentNotice}
            onDismiss={() => setStudentNotice(null)}
            style={{ marginTop: Spacing.sm }}
          />
        )}
      </Card>

      {studentsLoading && students.length === 0 ? (
        <LoadingSpinner />
      ) : studentsError ? (
        <EmptyState
          title="Could Not Load Student Timers"
          subtitle={studentsError}
          icon={<Timer size={48} color={c.error} />}
          action={<Button title="Retry" onPress={() => void loadStudents()} />}
        />
      ) : students.length === 0 ? (
        <EmptyState
          title="No Student Advising Windows"
          subtitle="Students appear here once they have a profile in the database."
          icon={<Timer size={48} color={c.textMuted} />}
        />
      ) : (
        students.map((student) => {
          const draft = timerDrafts[student.email] ?? {
            startsAt: toLocalDateTime(student.advisingStartsAt),
            duration: String(student.advisingDurationMinutes),
          };
          const user = userRows.find(
            (row) => String(row.email ?? '').toLowerCase() === student.email.toLowerCase()
          );
          const effectiveMax =
            user?.maxCredits != null ? String(user.maxCredits) : '—';
          const saving = savingEmail === student.email;
          const savingCredits = savingCreditsEmail === student.email.toLowerCase();
          return (
            <Card key={student.email} style={{ marginBottom: Spacing.md }}>
              <View style={styles.studentHeader}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.studentName}>
                    {student.name ?? student.email}
                  </Text>
                  <Text style={styles.studentMeta}>
                    {student.email} • ID {student.studentId || '—'}
                    {student.programCode ? ` • ${student.programCode}` : ''}
                  </Text>
                </View>
                <Badge variant={statusVariant(student.status)}>{student.status}</Badge>
              </View>

              <View style={styles.metaGrid}>
                <View style={styles.metaBox}>
                  <Text style={styles.metaLabel}>Current Start</Text>
                  <Text style={styles.metaValue}>
                    {student.advisingStartsAt
                      ? new Date(student.advisingStartsAt).toLocaleString()
                      : 'Not scheduled'}
                  </Text>
                </View>
                <View style={styles.metaBox}>
                  <Text style={styles.metaLabel}>Duration</Text>
                  <Text style={styles.metaValue}>
                    {student.advisingDurationMinutes} min
                  </Text>
                </View>
              </View>
              {student.advisingWindowResetAt && (
                <Text style={styles.resetMeta}>
                  Last timer reset {new Date(student.advisingWindowResetAt).toLocaleString()}
                </Text>
              )}

              <View style={styles.sectionGap} />
              <Text style={styles.subLabel}>Advising Timer</Text>
              <Input
                label="Start (YYYY-MM-DDTHH:mm, blank = none)"
                value={draft.startsAt}
                onChangeText={(text) =>
                  setTimerDrafts((previous) => ({
                    ...previous,
                    [student.email]: { ...draft, startsAt: text },
                  }))
                }
                placeholder="2026-12-22T10:00"
                autoCapitalize="none"
              />
              <Input
                label="Timer duration (15–180 minutes)"
                value={draft.duration}
                onChangeText={(text) =>
                  setTimerDrafts((previous) => ({
                    ...previous,
                    [student.email]: { ...draft, duration: text },
                  }))
                }
                keyboardType="numeric"
                placeholder="30"
              />
              <View style={styles.actionRow}>
                <Button
                  title="Save & Reset"
                  variant="secondary"
                  size="sm"
                  loading={saving}
                  disabled={saving || savingCredits}
                  onPress={() => void saveStudentTimer(student, true)}
                  leftIcon={<RotateCcw size={14} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Reset Now"
                  variant="outline"
                  size="sm"
                  disabled={saving || savingCredits}
                  onPress={() => void saveStudentTimer(student, true)}
                  leftIcon={<Clock size={14} color={c.textPrimary} />}
                  style={{ flex: 1 }}
                />
              </View>

              <View style={styles.sectionGap} />
              <Text style={styles.subLabel}>Credit Limit Override</Text>
              <Text style={styles.creditMeta}>
                <UserCheck size={12} color={c.textMuted} /> Effective cap right now:{' '}
                <Text style={styles.creditMetaStrong}>{effectiveMax} Cr</Text>
                {user?.customMaxCredits != null
                  ? ` (custom ${String(user.customMaxCredits)} Cr)`
                  : ' (standing default)'}
              </Text>
              <Input
                label="Custom max credits (blank = standing default)"
                value={
                  creditDrafts[student.email.toLowerCase()] ??
                  (user?.customMaxCredits != null ? String(user.customMaxCredits) : '')
                }
                onChangeText={(text) =>
                  setCreditDrafts((previous) => ({
                    ...previous,
                    [student.email.toLowerCase()]: text,
                  }))
                }
                keyboardType="numeric"
                placeholder="e.g. 18"
              />
              <Button
                title="Save Credit Limit"
                variant="primary"
                size="sm"
                loading={savingCredits}
                disabled={saving || savingCredits || !user}
                onPress={() => void saveCreditLimit(student.email)}
                leftIcon={<SlidersHorizontal size={14} color="#FFFFFF" />}
              />
            </Card>
          );
        })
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
    studentHeader: {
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
    metaGrid: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginTop: Spacing.sm,
    },
    metaBox: {
      flex: 1,
      padding: Spacing.sm,
      borderRadius: BorderRadius.sm,
      backgroundColor: c.background,
      borderWidth: 1,
      borderColor: c.border,
    },
    metaLabel: {
      ...Typography.small,
      color: c.textMuted,
      textTransform: 'uppercase',
    },
    metaValue: {
      ...Typography.captionBold,
      color: c.textPrimary,
      marginTop: 2,
    },
    resetMeta: {
      ...Typography.small,
      color: c.textMuted,
      marginTop: Spacing.xs,
    },
    sectionGap: {
      height: 1,
      backgroundColor: c.border,
      marginVertical: Spacing.md,
    },
    subLabel: {
      ...Typography.bodyBold,
      color: c.textPrimary,
      marginBottom: Spacing.sm,
    },
    actionRow: {
      flexDirection: 'row',
      gap: Spacing.sm,
    },
    creditMeta: {
      ...Typography.small,
      color: c.textSecondary,
      marginBottom: Spacing.sm,
    },
    creditMetaStrong: {
      color: c.textPrimary,
      fontWeight: '700',
    },
  });
