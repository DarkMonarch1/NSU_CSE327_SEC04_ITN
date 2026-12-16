/**
 * Admin Health Screen
 * System health monitoring for NSU Registrar Admin
 */

import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, RefreshControl } from 'react-native';
import { useAuth } from '@/hooks/useAuth';
import { adminApi } from '@/lib/api';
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
  Header,
} from '@/components/UI';
import {
  ShieldCheck,
  Database,
  Server,
  Wifi,
  WifiOff,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Info,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from 'lucide-react-native';
import { AdminHealth } from '@/types/api';
import { useQuery } from '@tanstack/react-query';

export default function AdminScreen() {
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
    staleTime: 30000, // 30 seconds
    refetchInterval: autoRefresh ? 30000 : false,
  });

  // Update last refresh time when data updates
  useEffect(() => {
    if (dataUpdatedAt) {
      setLastRefresh(new Date(dataUpdatedAt));
    }
  }, [dataUpdatedAt]);

  const handleRefresh = () => {
    refetch();
  };

  const toggleAutoRefresh = () => {
    setAutoRefresh(prev => !prev);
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
      <Header 
        title="System Health" 
        rightAction={
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={[
                styles.autoRefreshButton,
                autoRefresh && styles.autoRefreshButtonActive,
              ]}
              onPress={toggleAutoRefresh}
            >
              <Text style={[
                Typography.smallBold,
                autoRefresh ? styles.autoRefreshTextActive : styles.autoRefreshText,
              ]}>
                {autoRefresh ? 'Auto: ON' : 'Auto: OFF'}
              </Text>
            </TouchableOpacity>
            <Button variant="ghost" size="sm" onPress={handleRefresh} title="Refresh" />
          </View>
        } 
      />
      
      {lastRefresh && (
        <View style={styles.lastRefresh}>
          <Text style={styles.lastRefreshText}>
            Last updated: {lastRefresh.toLocaleTimeString()}
          </Text>
        </View>
      )}

      {health && (
        <>
          {/* Overall Status */}
          <Card style={styles.statusCard}>
            <View style={styles.statusHeader}>
              <View style={[
                styles.statusIndicator,
                health.status === 'healthy' ? styles.statusHealthy : styles.statusUnhealthy,
              ]} />
              <View>
                <Text style={[
                  Typography.h3,
                  health.status === 'healthy' ? styles.statusTitleHealthy : styles.statusTitleUnhealthy,
                ]}>
                  {health.status === 'healthy' ? 'System Healthy' : 'System Issues Detected'}
                </Text>
                <Text style={styles.statusTimestamp}>
                  {health.timestamp}
                </Text>
              </View>
            </View>
          </Card>

          {/* Service Checks */}
          <SectionHeader title="Service Checks" subtitle="Real-time infrastructure status" />
          
          <View style={styles.servicesGrid}>
            <ServiceCard
              title="Database"
              status={health.database}
              icon={Database}
              healthyColor={Colors.success}
              unhealthyColor={Colors.error}
            />
            {health.redis && (
              <ServiceCard
                title="Redis Cache"
                status={health.redis}
                icon={Server}
                healthyColor={Colors.success}
                unhealthyColor={Colors.error}
              />
            )}
            <ServiceCard
              title="API Server"
              status="connected"
              icon={Wifi}
              healthyColor={Colors.nsuTeal}
              unhealthyColor={Colors.error}
            />
          </View>

          {/* System Info */}
          <SectionHeader title="System Information" />
          
          <Card style={styles.infoCard}>
            <InfoRow label="Status" value={health.status} />
            <InfoRow label="Database" value={health.database} />
            {health.redis && <InfoRow label="Redis" value={health.redis} />}
            <InfoRow label="Timestamp" value={health.timestamp} />
          </Card>

          {/* Actions */}
          <SectionHeader title="Admin Actions" />
          
          <View style={styles.actionsGrid}>
            <ActionButton
              title="View Logs"
              subtitle="Check system logs"
              icon={Info}
              onPress={() => Alert.alert('Logs', 'Log viewing not implemented in mobile app')}
            />
            <ActionButton
              title="Clear Cache"
              subtitle="Flush Redis cache"
              icon={RefreshCw}
              onPress={() => Alert.alert('Cache', 'Cache clearing not implemented in mobile app')}
            />
            <ActionButton
              title="Restart Workers"
              subtitle="Restart background workers"
              icon={Server}
              onPress={() => Alert.alert('Workers', 'Worker restart not implemented in mobile app')}
            />
          </View>
        </>
      )}

      {isError && (
        <EmptyState
          title="Failed to Load Health"
          subtitle={error instanceof Error ? error.message : 'Unknown error'}
          icon={<AlertCircle size={48} color={Colors.error} />}
          action={<Button title="Retry" onPress={handleRefresh} />}
        />
      )}
    </Screen>
  );
}

function ServiceCard({ title, status, icon: Icon, healthyColor, unhealthyColor }: {
  title: string;
  status: string;
  icon: React.ComponentType<any>;
  healthyColor: string;
  unhealthyColor: string;
}) {
  const isHealthy = status === 'connected' || status === 'healthy' || status === 'ok';
  
  return (
    <Card style={styles.serviceCard}>
      <View style={styles.serviceIconContainer}>
        <Icon size={24} color={isHealthy ? healthyColor : unhealthyColor} />
      </View>
      <View style={styles.serviceContent}>
        <Text style={styles.serviceTitle}>{title}</Text>
        <View style={styles.serviceStatusRow}>
          <View style={[
            styles.serviceStatusDot,
            isHealthy ? styles.serviceStatusDotHealthy : styles.serviceStatusDotUnhealthy,
          ]} />
          <Text style={[
            Typography.captionBold,
            isHealthy ? styles.serviceStatusTextHealthy : styles.serviceStatusTextUnhealthy,
          ]}>
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function ActionButton({ title, subtitle, icon: Icon, onPress }: {
  title: string;
  subtitle: string;
  icon: React.ComponentType<any>;
  onPress: () => void;
}) {
  return (
    <TouchableOpacity style={styles.actionButton} onPress={onPress} activeOpacity={0.8}>
      <View style={styles.actionIconContainer}>
        <Icon size={20} color={Colors.nsuTeal} />
      </View>
      <View style={styles.actionContent}>
        <Text style={styles.actionTitle}>{title}</Text>
        <Text style={styles.actionSubtitle}>{subtitle}</Text>
      </View>
      <ChevronRight size={20} color={Colors.textMuted} />
    </TouchableOpacity>
  );
}

import { StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { ChevronRight } from 'lucide-react-native';

const styles = StyleSheet.create({
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  autoRefreshButton: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.border,
  },
  autoRefreshButtonActive: {
    backgroundColor: Colors.successBg,
  },
  autoRefreshText: {
    color: Colors.textSecondary,
  },
  autoRefreshTextActive: {
    color: Colors.success,
  },
  lastRefresh: {
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  lastRefreshText: {
    ...Typography.small,
    color: Colors.textMuted,
    textAlign: 'center',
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
    backgroundColor: Colors.success,
  },
  statusUnhealthy: {
    backgroundColor: Colors.error,
  },
  statusTitleHealthy: { color: Colors.success },
  statusTitleUnhealthy: { color: Colors.error },
  statusTimestamp: {
    ...Typography.caption,
    color: Colors.textSecondary,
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
    color: Colors.textPrimary,
    marginBottom: Spacing.xs,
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
  serviceStatusDotHealthy: { backgroundColor: Colors.success },
  serviceStatusDotUnhealthy: { backgroundColor: Colors.error },
  serviceStatusTextHealthy: { color: Colors.success },
  serviceStatusTextUnhealthy: { color: Colors.error },
  infoCard: {
    marginBottom: Spacing.md,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  infoLabel: {
    ...Typography.body,
    color: Colors.textSecondary,
  },
  infoValue: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
  },
  actionsGrid: {
    gap: Spacing.md,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.md,
    backgroundColor: Colors.white,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  actionIconContainer: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.nsuTeal + '20',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: Spacing.md,
  },
  actionContent: { flex: 1 },
  actionTitle: {
    ...Typography.bodyBold,
    color: Colors.textPrimary,
  },
  actionSubtitle: {
    ...Typography.caption,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});