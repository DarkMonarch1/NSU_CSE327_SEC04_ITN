import { useTheme, type ThemeColors } from '@/hooks/useTheme';
/**
 * Admin Health Screen
 * System health monitoring for NSU Registrar Admin
 */

import React, { useEffect, useState } from 'react';
import {
  View,
  TouchableOpacity,
  Alert,
  StyleSheet,
} from 'react-native';
import { Text } from '@/components/Primitives';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/api';
import {
  Colors,
  Typography,
  Spacing,
  BorderRadius,
  Screen,
  Card,
  Button,
  SectionHeader,
  LoadingSpinner,
  EmptyState,
} from '@/components/UI';
import {
  Database,
  Server,
  Wifi,
  AlertCircle,
  Info,
  RefreshCw,
  ChevronRight,
} from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';

const SERVICE_META: Record<string, { label: string; icon: React.ComponentType<any> }> = {
  api: { label: 'API Server', icon: Wifi },
  postgres: { label: 'PostgreSQL', icon: Database },
  redis: { label: 'Redis Cache', icon: Server },
};

export default function AdminScreen() {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const { session } = useAuth();
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [lastRefresh, setLastRefresh] = useState<Date | null>(null);

  const {
    data: health,
    isLoading,
    isError,
    refetch,
    error,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ['adminHealth'],
    queryFn: adminApi.getHealth,
    enabled: session?.role === 'admin',
    staleTime: 30000,
    refetchInterval: autoRefresh ? 30000 : false,
  });

  useEffect(() => {
    if (dataUpdatedAt) {
      setLastRefresh(new Date(dataUpdatedAt));
    }
  }, [dataUpdatedAt]);

  const handleRefresh = () => {
    refetch();
  };

  const toggleAutoRefresh = () => {
    setAutoRefresh((prev) => !prev);
  };

  if (isLoading && !health) {
    return (
      <Screen style={{ flex: 1, justifyContent: 'center' }}>
        <LoadingSpinner />
      </Screen>
    );
  }

  return (
    <Screen>
      {/* Controls Bar */}
      <View style={styles.toolbar}>
        <Text style={styles.lastRefreshText}>
          {lastRefresh ? `Updated ${lastRefresh.toLocaleTimeString()}` : 'System Monitor'}
        </Text>
        <View style={styles.headerActions}>
          <TouchableOpacity
            style={[
              styles.autoRefreshButton,
              autoRefresh && styles.autoRefreshButtonActive,
            ]}
            onPress={toggleAutoRefresh}
          >
            <Text
              style={[
                Typography.smallBold,
                autoRefresh ? styles.autoRefreshTextActive : styles.autoRefreshText,
              ]}
            >
              {autoRefresh ? 'Auto: ON' : 'Auto: OFF'}
            </Text>
          </TouchableOpacity>
          <Button
            variant="ghost"
            size="sm"
            onPress={handleRefresh}
            title="Refresh"
            style={{ width: 'auto' }}
          />
        </View>
      </View>

      {health && (
        <>
          {/* Overall Status */}
          <Card style={styles.statusCard}>
            <View style={styles.statusHeader}>
              <View
                style={[
                  styles.statusIndicator,
                  health.status === 'healthy' ? styles.statusHealthy : styles.statusUnhealthy,
                ]}
              />
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    Typography.h3,
                    health.status === 'healthy'
                      ? styles.statusTitleHealthy
                      : styles.statusTitleUnhealthy,
                  ]}
                >
                  {health.status === 'healthy' ? 'System Healthy' : `Status: ${health.status}`}
                </Text>
                <Text style={styles.statusTimestamp}>
                  Active Term: {health.termCode} • Catalog Source: {health.catalogInfo.source}
                </Text>
              </View>
            </View>
          </Card>

          {/* Service Checks */}
          <SectionHeader title="Service Checks" subtitle="Registered backend components" />

          <View style={styles.servicesGrid}>
            {health.services.map((serviceKey) => {
              const meta = SERVICE_META[serviceKey.toLowerCase()] ?? {
                label: serviceKey.toUpperCase(),
                icon: Server,
              };
              return (
                <ServiceCard
                  key={serviceKey}
                  title={meta.label}
                  status={health.status === 'healthy' ? 'online' : health.status}
                  icon={meta.icon}
                  healthyColor={c.success}
                  unhealthyColor={c.error}
                />
              );
            })}
          </View>

          {/* Catalog & System Info */}
          <SectionHeader title="Catalog & System Info" />

          <Card style={styles.infoCard}>
            <InfoRow label="Health Status" value={health.status} />
            <InfoRow label="Term Code" value={health.termCode} />
            <InfoRow label="Catalog Source" value={health.catalogInfo.source} />
            <InfoRow label="Courses Loaded" value={String(health.catalogInfo.courses)} />
            <InfoRow label="Total Sections" value={String(health.catalogInfo.sections)} />
            <InfoRow label="Archived Sections" value={String(health.catalogInfo.archivedSections)} />
            {health.catalogInfo.file && (
              <InfoRow label="Source File" value={health.catalogInfo.file} />
            )}
            <InfoRow label="Services" value={health.services.join(', ')} isLast />
          </Card>

          {/* Actions */}
          <SectionHeader title="Admin Actions" />

          <View style={styles.actionsGrid}>
            <ActionButton
              title="Refresh Health Snapshot"
              subtitle="Re-query /api/admin/health now"
              icon={RefreshCw}
              onPress={handleRefresh}
            />
            <ActionButton
              title="Catalog Summary"
              subtitle={`${health.catalogInfo.courses} courses, ${health.catalogInfo.sections} sections`}
              icon={Info}
              onPress={() =>
                Alert.alert(
                  'Catalog Info',
                  `Term: ${health.catalogInfo.termCode}\nSource: ${health.catalogInfo.source}\nCourses: ${health.catalogInfo.courses}\nSections: ${health.catalogInfo.sections}\nArchived: ${health.catalogInfo.archivedSections}`
                )
              }
            />
          </View>
        </>
      )}

      {isError && (
        <EmptyState
          title="Failed to Load Health"
          subtitle={error instanceof Error ? error.message : 'Unknown error'}
          icon={<AlertCircle size={48} color={c.error} />}
          action={<Button title="Retry" onPress={handleRefresh} />}
        />
      )}
    </Screen>
  );
}

function ServiceCard({
  title,
  status,
  icon: Icon,
  healthyColor,
  unhealthyColor,
}: {
  title: string;
  status: string;
  icon: React.ComponentType<any>;
  healthyColor: string;
  unhealthyColor: string;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  const isHealthy = status === 'online' || status === 'connected' || status === 'healthy' || status === 'ok';

  return (
    <Card style={styles.serviceCard}>
      <View style={styles.serviceIconContainer}>
        <Icon size={24} color={isHealthy ? healthyColor : unhealthyColor} />
      </View>
      <View style={styles.serviceContent}>
        <Text style={styles.serviceTitle}>{title}</Text>
        <View style={styles.serviceStatusRow}>
          <View
            style={[
              styles.serviceStatusDot,
              isHealthy ? styles.serviceStatusDotHealthy : styles.serviceStatusDotUnhealthy,
            ]}
          />
          <Text
            style={[
              Typography.captionBold,
              isHealthy ? styles.serviceStatusTextHealthy : styles.serviceStatusTextUnhealthy,
            ]}
          >
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function InfoRow({
  label,
  value,
  isLast = false,
}: {
  label: string;
  value: string;
  isLast?: boolean;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <View style={[styles.infoRow, isLast && { borderBottomWidth: 0 }]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function ActionButton({
  title,
  subtitle,
  icon: Icon,
  onPress,
}: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<any>;
  onPress: () => void;
}) {
  const { colors: c } = useTheme();
  const styles = React.useMemo(() => createStyles(c), [c]);
  return (
    <TouchableOpacity style={styles.actionButton} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.actionIconContainer}>
        <Icon size={20} color={c.nsuTeal} />
      </View>
      <View style={styles.actionContent}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionSubtitle}>{subtitle}</Text>
      </View>
      <ChevronRight size={20} color={c.textMuted} />
    </TouchableOpacity>
  );
}

const createStyles = (c: ThemeColors) => StyleSheet.create({
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: Spacing.md,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  autoRefreshButton: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    backgroundColor: c.border,
  },
  autoRefreshButtonActive: {
    backgroundColor: c.successBg,
  },
  autoRefreshText: {
    color: c.textSecondary,
  },
  autoRefreshTextActive: {
    color: c.success,
  },
  lastRefreshText: {
    ...Typography.small,
    color: c.textMuted,
  },
  statusCard: {
    marginBottom: Spacing.md,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
  },
  statusIndicator: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  statusHealthy: {
    backgroundColor: c.success,
  },
  statusUnhealthy: {
    backgroundColor: c.error,
  },
  statusTitleHealthy: { color: c.success },
  statusTitleUnhealthy: { color: c.error },
  statusTimestamp: {
    ...Typography.caption,
    color: c.textSecondary,
    marginTop: 2,
  },
  servicesGrid: {
    flexDirection: 'row',
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  serviceCard: {
    flex: 1,
    padding: Spacing.md,
  },
  serviceIconContainer: {
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  serviceContent: { alignItems: 'center' },
  serviceTitle: {
    ...Typography.captionBold,
    color: c.textPrimary,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  serviceStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
  },
  serviceStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  serviceStatusDotHealthy: { backgroundColor: c.success },
  serviceStatusDotUnhealthy: { backgroundColor: c.error },
  serviceStatusTextHealthy: { color: c.success },
  serviceStatusTextUnhealthy: { color: c.error },
  infoCard: {
    marginBottom: Spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  infoLabel: {
    ...Typography.body,
    color: c.textSecondary,
  },
  infoValue: {
    ...Typography.bodyBold,
    ...Typography.numericBold,
    color: c.textPrimary,
    flexShrink: 1,
    textAlign: 'right',
  },
  actionsGrid: {
    gap: Spacing.md,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: c.cardBackground,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: c.border,
  },
  actionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    backgroundColor: c.nsuTeal + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  actionContent: { flex: 1 },
  actionTitle: {
    ...Typography.bodyBold,
    color: c.textPrimary,
  },
  actionSubtitle: {
    ...Typography.caption,
    color: c.textSecondary,
    marginTop: 2,
  },
});
