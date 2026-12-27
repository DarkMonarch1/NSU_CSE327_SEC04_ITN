import React, { useMemo, useState } from 'react';
import {
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { GitBranch, CheckCircle2, Unlock, Lock, Search } from 'lucide-react-native';
import { Text } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { Card, LoadingSpinner, Spacing, BorderRadius } from '@/components/UI';
import { catalogApi, studentApi } from '@/lib/api';

type RoadmapStatus = 'Completed' | 'Available' | 'Locked';

export default function PrerequisiteRoadmapScreen() {
  const { session } = useAuth();
  const { colors } = useTheme();
  const [filter, setFilter] = useState<'All' | RoadmapStatus>('All');
  const [search, setSearch] = useState('');

  const coursesQuery = useQuery({
    queryKey: ['catalog-courses'],
    queryFn: () => catalogApi.getCourses(),
    enabled: !!session,
  });

  const completedQuery = useQuery({
    queryKey: ['completedCourses', session?.studentId],
    queryFn: () => studentApi.getCompletedCourses(),
    enabled: !!session && session.role === 'student',
  });

  const completedSet = useMemo(() => {
    const set = new Set<string>();
    for (const c of completedQuery.data?.completedCourses ?? []) {
      set.add(c.code.toUpperCase());
    }
    return set;
  }, [completedQuery.data]);

  const roadmapItems = useMemo(() => {
    const courses = coursesQuery.data ?? [];
    return courses.map((course) => {
      const code = course.code.toUpperCase();
      const prereqs = (course.prerequisiteCodes ?? []).map((p) => p.toUpperCase());
      const isCompleted = completedSet.has(code);
      const missingPrereqs = prereqs.filter((p) => !completedSet.has(p));

      let status: RoadmapStatus = 'Available';
      if (isCompleted) status = 'Completed';
      else if (missingPrereqs.length > 0) status = 'Locked';

      return {
        ...course,
        prereqs,
        missingPrereqs,
        status,
      };
    });
  }, [coursesQuery.data, completedSet]);

  const counts = useMemo(() => {
    let Completed = 0;
    let Available = 0;
    let Locked = 0;
    for (const item of roadmapItems) {
      if (item.status === 'Completed') Completed++;
      else if (item.status === 'Available') Available++;
      else Locked++;
    }
    return { Completed, Available, Locked };
  }, [roadmapItems]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roadmapItems.filter((item) => {
      if (filter !== 'All' && item.status !== filter) return false;
      if (!q) return true;
      return (
        item.code.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q)
      );
    });
  }, [roadmapItems, filter, search]);

  if (coursesQuery.isLoading || completedQuery.isLoading) {
    return <LoadingSpinner />;
  }

  return (
    <ScrollView
      style={[styles.container, { backgroundColor: colors.background }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.headerRow}>
        <GitBranch size={22} color={colors.nsuTeal} />
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Prerequisite Roadmap
        </Text>
      </View>

      <View style={styles.summaryRow}>
        <Card style={styles.summaryBox}>
          <Text style={[styles.summaryNum, { color: '#10b981' }]}>
            {counts.Completed}
          </Text>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
            Completed
          </Text>
        </Card>
        <Card style={styles.summaryBox}>
          <Text style={[styles.summaryNum, { color: colors.nsuTeal }]}>
            {counts.Available}
          </Text>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
            Available
          </Text>
        </Card>
        <Card style={styles.summaryBox}>
          <Text style={[styles.summaryNum, { color: '#f59e0b' }]}>
            {counts.Locked}
          </Text>
          <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>
            Locked
          </Text>
        </Card>
      </View>

      <View
        style={[
          styles.searchBox,
          { backgroundColor: colors.cardBackground, borderColor: colors.border },
        ]}
      >
        <Search size={16} color={colors.textSecondary} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search course code or title..."
          placeholderTextColor={colors.textSecondary}
          style={[styles.searchInput, { color: colors.textPrimary }]}
        />
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
      >
        {(['All', 'Completed', 'Available', 'Locked'] as const).map((tab) => {
          const active = filter === tab;
          return (
            <TouchableOpacity
              key={tab}
              onPress={() => setFilter(tab)}
              style={[
                styles.filterChip,
                {
                  borderColor: active ? colors.nsuTeal : colors.border,
                  backgroundColor: active ? colors.nsuTeal : colors.cardBackground,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 13,
                  fontWeight: '600',
                  color: active ? '#ffffff' : colors.textPrimary,
                }}
              >
                {tab}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {filteredItems.map((item) => {
        const statusColor =
          item.status === 'Completed'
            ? '#10b981'
            : item.status === 'Available'
            ? colors.nsuTeal
            : '#f59e0b';

        return (
          <Card key={item.code} style={styles.courseCard}>
            <View style={styles.courseTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.courseCode, { color: colors.textPrimary }]}>
                  {item.code} · {item.credits} cr
                </Text>
                <Text style={[styles.courseTitle, { color: colors.textSecondary }]}>
                  {item.title}
                </Text>
              </View>
              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: `${statusColor}20` },
                ]}
              >
                {item.status === 'Completed' && (
                  <CheckCircle2 size={14} color={statusColor} />
                )}
                {item.status === 'Available' && (
                  <Unlock size={14} color={statusColor} />
                )}
                {item.status === 'Locked' && (
                  <Lock size={14} color={statusColor} />
                )}
                <Text style={[styles.statusText, { color: statusColor }]}>
                  {item.status}
                </Text>
              </View>
            </View>

            {item.prereqs.length > 0 ? (
              <Text style={[styles.prereqText, { color: colors.textSecondary }]}>
                Prerequisites: {item.prereqs.join(', ')}
                {item.missingPrereqs.length > 0
                  ? ` (Missing: ${item.missingPrereqs.join(', ')})`
                  : ' (All met)'}
              </Text>
            ) : (
              <Text style={[styles.prereqText, { color: colors.textSecondary }]}>
                No prerequisites
              </Text>
            )}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: Spacing.md, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: Spacing.md,
  },
  title: { fontSize: 20, fontWeight: '700' },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: Spacing.md,
  },
  summaryBox: {
    flex: 1,
    padding: Spacing.sm,
    alignItems: 'center',
  },
  summaryNum: { fontSize: 20, fontWeight: '700' },
  summaryLabel: { fontSize: 12, marginTop: 2 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: Spacing.sm,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterRow: { flexDirection: 'row', marginBottom: Spacing.md },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    marginRight: 8,
  },
  courseCard: { padding: Spacing.md, marginBottom: Spacing.sm },
  courseTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  courseCode: { fontSize: 15, fontWeight: '700' },
  courseTitle: { fontSize: 13, marginTop: 2 },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  statusText: { fontSize: 12, fontWeight: '600' },
  prereqText: { fontSize: 12, marginTop: 8 },
});
