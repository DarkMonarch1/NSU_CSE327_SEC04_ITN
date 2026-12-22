import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Admin DB Quick-Edit Tab
 * Inline view & edit of users, courses, sections, and seat_requests from the phone.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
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
  Select,
  Badge,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
  AlertBanner,
  Modal,
} from '@/components/UI';
import {
  Database,
  Search,
  Pencil,
  Save,
  RefreshCw,
  ShieldAlert,
  Users,
  BookOpen,
  LayoutGrid,
  Inbox,
} from 'lucide-react-native';
import type { AdminDatabaseTable } from '@/types/api';

const TABLES: ReadonlyArray<{
  value: AdminDatabaseTable;
  label: string;
  icon: typeof Database;
}> = [
  { value: 'users', label: 'Users', icon: Users },
  { value: 'courses', label: 'Courses', icon: BookOpen },
  { value: 'sections', label: 'Sections', icon: LayoutGrid },
  { value: 'seat_requests', label: 'Seat Requests', icon: Inbox },
];

const TABLE_ID: Record<AdminDatabaseTable, string> = {
  courses: 'code',
  sections: 'id',
  seat_requests: 'id',
  users: 'id',
};

const TABLE_FIELDS: Record<AdminDatabaseTable, readonly string[]> = {
  courses: ['title', 'credits', 'department', 'minCreditsRequired', 'prerequisiteCodes'],
  sections: ['instructor', 'capacity', 'waitlisted', 'isArchived', 'archivedNote'],
  seat_requests: ['reason', 'status'],
  users: ['studentId', 'role', 'customMaxCredits'],
};

const FIELD_LABELS: Record<string, string> = {
  title: 'Title',
  credits: 'Credits',
  department: 'Department',
  minCreditsRequired: 'Min. Credits Required',
  prerequisiteCodes: 'Prerequisite Codes (comma separated)',
  instructor: 'Instructor',
  capacity: 'Capacity',
  waitlisted: 'Waitlisted',
  isArchived: 'Archived',
  archivedNote: 'Archived Note',
  reason: 'Reason',
  status: 'Status',
  studentId: 'Student ID',
  role: 'Role',
  customMaxCredits: 'Custom Max Credits',
};

const ROLE_OPTIONS = [
  { value: 'student', label: 'Student' },
  { value: 'faculty', label: 'Faculty' },
  { value: 'admin', label: 'Admin' },
  { value: 'chair_ece', label: 'Chairman — ECE (CSE & EEE)' },
  { value: 'chair_cee', label: 'Chairman — CEE' },
  { value: 'chair_arch', label: 'Chairman — Architecture' },
  { value: 'chair_mps', label: 'Chairman — Mathematics & Physics' },
  { value: 'chair_af', label: 'Chairman — Accounting & Finance' },
  { value: 'chair_econ', label: 'Chairman — Economics' },
  { value: 'chair_mgt', label: 'Chairman — Management' },
  { value: 'chair_mkt', label: 'Chairman — Marketing & IB' },
  { value: 'chair_eng', label: 'Chairman — English & Modern Languages' },
  { value: 'chair_pss', label: 'Chairman — Political Science & Sociology' },
  { value: 'chair_law', label: 'Chairman — Law' },
  { value: 'chair_bbt', label: 'Chairman — Biochemistry & Microbiology' },
  { value: 'chair_esm', label: 'Chairman — Environmental Science & Mgmt' },
  { value: 'chair_pharm', label: 'Chairman — Pharmaceutical Sciences' },
  { value: 'chair_dph', label: 'Chairman — Public Health' },
] as const;

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
] as const;

const BOOLEAN_OPTIONS = [
  { value: 'false', label: 'No' },
  { value: 'true', label: 'Yes' },
] as const;

function toDraftValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (value == null) return '';
  return String(value);
}

function rowTitle(table: AdminDatabaseTable, row: Record<string, unknown>): string {
  if (table === 'users') {
    return `${String(row.name ?? row.email ?? 'User')}`;
  }
  if (table === 'courses') {
    return `${String(row.code ?? '')} — ${String(row.title ?? '')}`;
  }
  if (table === 'sections') {
    return `${String(row.courseCode ?? '')} Sec ${String(row.sectionNo ?? '')}`;
  }
  return `Request ${String(row.id ?? '')}`;
}

function rowSubtitle(table: AdminDatabaseTable, row: Record<string, unknown>): string {
  if (table === 'users') {
    const role = String(row.role ?? 'student');
    const cap = row.maxCredits != null ? ` • max ${String(row.maxCredits)} Cr` : '';
    const custom =
      row.customMaxCredits != null ? ` • override ${String(row.customMaxCredits)} Cr` : '';
    return `${String(row.email ?? '—')} • ${role}${row.studentId ? ` • ID ${String(row.studentId)}` : ''}${cap}${custom}`;
  }
  if (table === 'courses') {
    const prereqs = Array.isArray(row.prerequisiteCodes) ? row.prerequisiteCodes.join(', ') : '';
    return `${String(row.department ?? '')} • ${String(row.credits ?? '')} Cr${prereqs ? ` • prereq: ${prereqs}` : ''}`;
  }
  if (table === 'sections') {
    return `${String(row.termCode ?? '')} • ${String(row.instructor ?? 'TBA')} • ${String(row.enrolled ?? 0)}/${String(row.capacity ?? 0)} enrolled • waitlist ${String(row.waitlisted ?? 0)}${row.isArchived ? ' • ARCHIVED' : ''}`;
  }
  const seatStatus = String(row.status ?? 'pending');
  return `${String(row.studentName ?? row.studentId ?? '')} • ${String(row.courseCode ?? '')} Sec ${String(row.sectionNumber ?? '')} • ${seatStatus}`;
}

export default function DbQuickEditScreen() {
  const { colors: c } = useTheme();
  const styles = useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const isAdmin = session?.role === 'admin';

  const [table, setTable] = useState<AdminDatabaseTable>('users');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [visibleCount, setVisibleCount] = useState(25);
  const [editingRow, setEditingRow] = useState<Record<string, unknown> | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadTable = async (target: AdminDatabaseTable) => {
    if (!session?.token) return;
    setLoading(true);
    setNotice(null);
    try {
      const { rows: nextRows } = await adminApi.getTable(target);
      setRows(nextRows);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : `Could not load the ${target} table.`
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!isAdmin) return;
    setVisibleCount(25);
    setSearch('');
    setEditingRow(null);
    void loadTable(table);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, session?.token, table]);

  const openEditor = (row: Record<string, unknown>) => {
    const nextDraft: Record<string, string> = {};
    for (const field of TABLE_FIELDS[table]) {
      nextDraft[field] = toDraftValue(row[field]);
    }
    setDraft(nextDraft);
    setEditingRow(row);
    setNotice(null);
  };

  const saveRow = async () => {
    if (!session?.token || !editingRow) return;
    const id = String(editingRow[TABLE_ID[table]] ?? '');
    if (!id) return;
    const changes: Record<string, unknown> = {};
    for (const field of TABLE_FIELDS[table]) {
      const value = draft[field] ?? '';
      if (field === 'credits' || field === 'capacity' || field === 'waitlisted') {
        changes[field] = Number(value);
      } else if (field === 'minCreditsRequired' || field === 'customMaxCredits') {
        changes[field] = value.trim() ? Number(value) : null;
      } else if (field === 'prerequisiteCodes') {
        changes[field] = value
          .split(',')
          .map((code) => code.trim())
          .filter(Boolean);
      } else if (field === 'isArchived') {
        changes[field] = value === 'true';
      } else if (field === 'archivedNote') {
        changes[field] = value.trim() ? value : null;
      } else {
        changes[field] = value;
      }
    }
    setSavingId(id);
    try {
      const { row: updated } = await adminApi.patchTableRecord(table, id, changes);
      setRows((previous) =>
        previous.map((row) =>
          String(row[TABLE_ID[table]]) === id ? { ...row, ...updated } : row
        )
      );
      setEditingRow(null);
      setNotice(`Saved ${id} in ${table}.`);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : `Could not save ${id}.`
      );
    } finally {
      setSavingId(null);
    }
  };

  if (!isAdmin) {
    return (
      <Screen>
        <EmptyState
          title="Admin Access Only"
          subtitle="Database quick-edit is restricted to the Registrar Admin account."
          icon={<ShieldAlert size={48} color={c.textMuted} />}
        />
      </Screen>
    );
  }

  const query = search.trim().toLowerCase();
  const filteredRows = query
    ? rows.filter((row) =>
        Object.values(row).some((value) =>
          toDraftValue(value).toLowerCase().includes(query)
        )
      )
    : rows;
  const visibleRows = filteredRows.slice(0, visibleCount);
  const activeTable = TABLES.find((item) => item.value === table);

  return (
    <Screen>
      <Card style={{ marginBottom: Spacing.md }}>
        <SectionHeader
          title="Database Quick-Edit"
          subtitle={`${rows.length} row(s) in ${table} • inline edit from your phone`}
          action={
            <TouchableOpacity
              onPress={() => void loadTable(table)}
              style={styles.refreshButton}
              accessibilityLabel="Refresh table"
            >
              {loading ? (
                <ActivityIndicator size="small" color={c.nsuTeal} />
              ) : (
                <RefreshCw size={16} color={c.nsuTeal} />
              )}
            </TouchableOpacity>
          }
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.tableTabs}>
            {TABLES.map((tab) => {
              const Icon = tab.icon;
              const active = table === tab.value;
              return (
                <TouchableOpacity
                  key={tab.value}
                  onPress={() => {
                    if (tab.value !== table) setTable(tab.value);
                  }}
                  style={[styles.tableTab, active && styles.tableTabActive]}
                  accessibilityRole="button"
                >
                  <Icon size={14} color={active ? '#FFFFFF' : c.textSecondary} />
                  <Text
                    style={[styles.tableTabText, active && styles.tableTabTextActive]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
        <View style={styles.searchWrap}>
          <Search size={16} color={c.textMuted} />
          <Input
            value={search}
            onChangeText={setSearch}
            placeholder={`Search ${table}...`}
            autoCapitalize="none"
            style={styles.searchInput}
          />
        </View>
      </Card>

      {notice && (
        <AlertBanner
          variant={/saved/i.test(notice) ? 'success' : 'warning'}
          message={notice}
          onDismiss={() => setNotice(null)}
          style={{ marginBottom: Spacing.md }}
        />
      )}

      {loading && rows.length === 0 ? (
        <LoadingSpinner />
      ) : filteredRows.length === 0 ? (
        <EmptyState
          title={query ? 'No Matching Rows' : `No ${table} Rows`}
          subtitle={
            query
              ? 'Try a different search term.'
              : 'The database table is empty or unavailable.'
          }
          icon={<Database size={48} color={c.textMuted} />}
        />
      ) : (
        <>
          {visibleRows.map((row, index) => {
            const id = String(row[TABLE_ID[table]] ?? index);
            return (
              <Card key={id} style={styles.rowCard}>
                <View style={styles.rowHeader}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={styles.rowTitle}>{rowTitle(table, row)}</Text>
                    <Text style={styles.rowSubtitle}>{rowSubtitle(table, row)}</Text>
                    {table === 'seat_requests' && row.reason ? (
                      <Text style={styles.rowReason} numberOfLines={2}>
                        “{String(row.reason)}”
                      </Text>
                    ) : null}
                  </View>
                  <Button
                    title="Edit"
                    variant="outline"
                    size="sm"
                    onPress={() => openEditor(row)}
                    leftIcon={<Pencil size={13} color={c.textPrimary} />}
                  />
                </View>
                <View style={styles.rowIdRow}>
                  <Badge variant="default">{TABLE_ID[table]}: {id}</Badge>
                  {table === 'users' && row.role ? (
                    <Badge
                      variant={
                        row.role === 'admin'
                          ? 'error'
                          : row.role === 'student'
                            ? 'info'
                            : 'success'
                      }
                    >
                      {String(row.role)}
                    </Badge>
                  ) : null}
                  {table === 'sections' && row.isArchived ? (
                    <Badge variant="warning">ARCHIVED</Badge>
                  ) : null}
                  {table === 'seat_requests' && row.status ? (
                    <Badge
                      variant={
                        row.status === 'approved'
                          ? 'success'
                          : row.status === 'rejected'
                            ? 'error'
                            : 'warning'
                      }
                    >
                      {String(row.status).toUpperCase()}
                    </Badge>
                  ) : null}
                </View>
              </Card>
            );
          })}
          {filteredRows.length > visibleCount && (
            <Button
              title={`Show more (${filteredRows.length - visibleCount} remaining)`}
              variant="outline"
              onPress={() => setVisibleCount((count) => count + 25)}
              style={{ marginBottom: Spacing.lg }}
            />
          )}
        </>
      )}

      <Modal
        visible={editingRow !== null}
        onClose={() => {
          if (!savingId) setEditingRow(null);
        }}
        title={
          editingRow
            ? `Edit ${activeTable?.label ?? table}: ${String(
                editingRow[TABLE_ID[table]] ?? ''
              )}`
            : 'Edit Row'
        }
      >
        <ScrollView showsVerticalScrollIndicator={false}>
          {editingRow && (
            <>
              <Text style={{ ...Typography.small, color: c.textMuted, marginBottom: Spacing.sm }}>
                {rowTitle(table, editingRow)}
              </Text>
              {TABLE_FIELDS[table].map((field) => {
                if (field === 'role') {
                  return (
                    <Select
                      key={field}
                      label={FIELD_LABELS[field] ?? field}
                      value={draft[field] ?? 'student'}
                      onChange={(value) =>
                        setDraft((previous) => ({ ...previous, role: value }))
                      }
                      options={ROLE_OPTIONS}
                    />
                  );
                }
                if (field === 'status') {
                  return (
                    <Select
                      key={field}
                      label={FIELD_LABELS[field] ?? field}
                      value={draft[field] ?? 'pending'}
                      onChange={(value) =>
                        setDraft((previous) => ({ ...previous, status: value }))
                      }
                      options={STATUS_OPTIONS}
                    />
                  );
                }
                if (field === 'isArchived') {
                  return (
                    <Select
                      key={field}
                      label={FIELD_LABELS[field] ?? field}
                      value={(draft[field] ?? 'false') === 'true' ? 'true' : 'false'}
                      onChange={(value) =>
                        setDraft((previous) => ({ ...previous, isArchived: value }))
                      }
                      options={BOOLEAN_OPTIONS}
                    />
                  );
                }
                const numeric =
                  field === 'credits' ||
                  field === 'capacity' ||
                  field === 'waitlisted' ||
                  field === 'minCreditsRequired' ||
                  field === 'customMaxCredits';
                return (
                  <Input
                    key={field}
                    label={FIELD_LABELS[field] ?? field}
                    value={draft[field] ?? ''}
                    onChangeText={(text) =>
                      setDraft((previous) => ({ ...previous, [field]: text }))
                    }
                    keyboardType={numeric ? 'numeric' : 'default'}
                    autoCapitalize={field === 'prerequisiteCodes' ? 'characters' : 'sentences'}
                    multiline={field === 'reason'}
                    numberOfLines={field === 'reason' ? 3 : undefined}
                    placeholder={
                      field === 'customMaxCredits' || field === 'minCreditsRequired'
                        ? 'Blank = none'
                        : undefined
                    }
                  />
                );
              })}
              <View style={styles.modalActions}>
                <Button
                  title="Save Changes"
                  variant="secondary"
                  loading={savingId !== null}
                  disabled={savingId !== null}
                  onPress={() => void saveRow()}
                  leftIcon={<Save size={15} color="#FFFFFF" />}
                  style={{ flex: 1 }}
                />
                <Button
                  title="Cancel"
                  variant="outline"
                  disabled={savingId !== null}
                  onPress={() => setEditingRow(null)}
                  style={{ flex: 1 }}
                />
              </View>
            </>
          )}
        </ScrollView>
      </Modal>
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
    tableTabs: {
      flexDirection: 'row',
      gap: Spacing.xs,
      paddingBottom: Spacing.xs,
    },
    tableTab: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      minHeight: 36,
      paddingVertical: 8,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.full,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
    },
    tableTabActive: {
      backgroundColor: c.nsuNavy,
      borderColor: c.nsuNavy,
    },
    tableTabText: {
      ...Typography.captionBold,
      color: c.textSecondary,
    },
    tableTabTextActive: {
      color: '#FFFFFF',
    },
    searchWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: Spacing.xs,
      marginTop: Spacing.sm,
      paddingLeft: Spacing.sm,
      borderRadius: BorderRadius.sm,
      borderWidth: 1,
      borderColor: c.border,
      backgroundColor: c.background,
    },
    searchInput: {
      borderWidth: 0,
      backgroundColor: 'transparent',
      paddingVertical: 10,
      marginBottom: 0,
    },
    rowCard: {
      marginBottom: Spacing.sm,
    },
    rowHeader: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: Spacing.sm,
    },
    rowTitle: {
      ...Typography.bodyBold,
      color: c.textPrimary,
    },
    rowSubtitle: {
      ...Typography.small,
      color: c.textSecondary,
      marginTop: 2,
    },
    rowReason: {
      ...Typography.small,
      color: c.textMuted,
      marginTop: Spacing.xs,
      fontStyle: 'italic',
    },
    rowIdRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: Spacing.xs,
      marginTop: Spacing.sm,
    },
    modalActions: {
      flexDirection: 'row',
      gap: Spacing.sm,
      marginBottom: Spacing.md,
    },
  });
