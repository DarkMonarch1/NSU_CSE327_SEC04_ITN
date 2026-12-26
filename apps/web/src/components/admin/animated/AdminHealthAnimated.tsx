'use client';

import React, { useState } from 'react';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { useAuth } from '@/hooks/useAuth';
import { PortalAnimatedShell } from '@/components/portal/animated/PortalAnimatedShell';
import { useAdminHealthData } from './hooks/useAdminHealthData';
import { AdminTelemetrySection } from './AdminTelemetrySection';
import { AdminAdvisingWindowsSection } from './AdminAdvisingWindowsSection';
import { AdminDatabaseEditorSection } from './AdminDatabaseEditorSection';

interface AdminHealthWorkspaceProps {
  searchQuery: string;
}

function AdminHealthWorkspace({ searchQuery }: AdminHealthWorkspaceProps) {
  const {
    metrics,
    autoScaleApiNodes,
    acknowledgeIncident,
    catalogInfo,
    sseConnected,
    realtimeTransport,
    pushToast,
  } = useSmartAdvisor();
  const { session } = useAuth();

  const data = useAdminHealthData({
    token: session?.token,
    searchQuery,
    pushToast,
  });

  return (
    <div className="flex flex-col gap-5 min-w-0">
      <AdminTelemetrySection
        metrics={metrics}
        adminHealth={data.adminHealth}
        catalogInfo={catalogInfo}
        sseConnected={sseConnected}
        realtimeTransport={realtimeTransport}
        onAcknowledgeIncident={() => {
          acknowledgeIncident();
          pushToast('Telemetry incident acknowledged.', 'info');
        }}
        onAutoScaleNodes={() => {
          autoScaleApiNodes();
          pushToast(
            `Provisioned +2 API worker nodes (${metrics.apiNodes + 2} active).`,
            'success'
          );
        }}
      />

      <AdminAdvisingWindowsSection
        searchQuery={searchQuery}
        windowDuration={data.windowDuration}
        onWindowDurationChange={data.setWindowDuration}
        windowSaving={data.windowSaving}
        windowNotice={data.windowNotice}
        onSaveWindowDuration={() => void data.saveWindowDuration()}
        studentWindows={data.studentWindows}
        studentWindowDrafts={data.studentWindowDrafts}
        onUpdateStudentDraft={data.updateStudentDraft}
        studentWindowsLoading={data.studentWindowsLoading}
        studentWindowSavingEmail={data.studentWindowSavingEmail}
        studentWindowNotice={data.studentWindowNotice}
        studentVisibleCount={data.studentVisibleCount}
        onLoadMoreStudents={data.loadMoreStudents}
        onSaveStudentWindow={(student) => void data.saveStudentWindow(student)}
      />

      <AdminDatabaseEditorSection
        searchQuery={searchQuery}
        selectedTable={data.selectedTable}
        onSelectTable={data.selectDatabaseTable}
        tableRows={data.tableRows}
        tableDrafts={data.tableDrafts}
        onUpdateFieldDraft={data.updateTableFieldDraft}
        tableVisibleCount={data.tableVisibleCount}
        onLoadMoreRows={data.loadMoreTableRows}
        tableLoading={data.tableLoading}
        tableSavingId={data.tableSavingId}
        tableNotice={data.tableNotice}
        onSaveRow={(row) => void data.saveTableRow(row)}
      />
    </div>
  );
}

export function AdminHealthAnimated() {
  const [searchQuery, setSearchQuery] = useState('');

  return (
    <PortalAnimatedShell
      portalKind="admin"
      activeNav="health"
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      searchPlaceholder="Search student windows or DB records…"
    >
      <AdminHealthWorkspace searchQuery={searchQuery} />
    </PortalAnimatedShell>
  );
}
