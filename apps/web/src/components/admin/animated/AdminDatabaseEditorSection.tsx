'use client';

import React, { useMemo } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Loader2, Save } from 'lucide-react';
import type { AdminDatabaseTable } from '@/lib/api';
import {
  PORTAL_EASE,
  PortalMotionCard,
  PortalTactileButton,
} from '@/components/portal/animated/PortalAnimatedWidgets';
import {
  ADMIN_TABLE_FIELDS,
  ADMIN_TABLE_ID,
  FIELD_LABELS,
  getUserIdFieldLabel,
  TABLE_PAGE_SIZE,
  USER_ROLE_OPTIONS,
} from './adminHealthConfig';

export interface AdminDatabaseEditorSectionProps {
  searchQuery: string;
  selectedTable: AdminDatabaseTable;
  onSelectTable: (table: AdminDatabaseTable) => void;
  tableRows: Record<string, unknown>[];
  tableDrafts: Record<string, Record<string, string>>;
  onUpdateFieldDraft: (id: string, field: string, value: string) => void;
  tableVisibleCount: number;
  onLoadMoreRows: () => void;
  tableLoading: boolean;
  tableSavingId: string | null;
  tableNotice: string | null;
  onSaveRow: (row: Record<string, unknown>) => void;
}

export function AdminDatabaseEditorSection({
  searchQuery,
  selectedTable,
  onSelectTable,
  tableRows,
  tableDrafts,
  onUpdateFieldDraft,
  tableVisibleCount,
  onLoadMoreRows,
  tableLoading,
  tableSavingId,
  tableNotice,
  onSaveRow,
}: AdminDatabaseEditorSectionProps) {
  const prefersReduced = useReducedMotion();
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredTableRows = useMemo(() => {
    if (!normalizedQuery) return tableRows;
    return tableRows.filter((row) => {
      const id = String(row[ADMIN_TABLE_ID[selectedTable]] ?? '');
      const fieldText = ADMIN_TABLE_FIELDS[selectedTable]
        .map((field) =>
          Array.isArray(row[field]) ? row[field].join(', ') : String(row[field] ?? '')
        )
        .join(' ');
      return `${id} ${fieldText}`.toLowerCase().includes(normalizedQuery);
    });
  }, [tableRows, selectedTable, normalizedQuery]);

  const visibleTableRows = useMemo(
    () => filteredTableRows.slice(0, tableVisibleCount),
    [filteredTableRows, tableVisibleCount]
  );

  return (
    <PortalMotionCard delay={0.1}>
      <div className="crest-card-head">
        <div>
          <h2 className="crest-card-title">Database Tables Quick-Edit</h2>
          <p className="crest-subtle mt-0.5">
            Modify courses, sections, seat requests, and user roles with instant persistence.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="portal-badge info crest-tabular">
            Showing {visibleTableRows.length} of {filteredTableRows.length}
          </span>
          <select
            value={selectedTable}
            onChange={(event) => onSelectTable(event.target.value as AdminDatabaseTable)}
            aria-label="Database table"
            className="crest-native crest-mono"
          >
            <option value="courses">courses</option>
            <option value="sections">sections</option>
            <option value="seat_requests">seat_requests</option>
            <option value="users">users</option>
          </select>
        </div>
      </div>

      <AnimatePresence>
        {tableNotice && (
          <motion.div
            key="table-notice"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: PORTAL_EASE }}
            className="crest-banner info"
            role="status"
          >
            <span>{tableNotice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {tableLoading ? (
        <div className="portal-tile">
          <p className="crest-subtle">Loading table records…</p>
        </div>
      ) : filteredTableRows.length === 0 ? (
        <div className="portal-tile">
          <p className="crest-subtle">
            {normalizedQuery
              ? `No ${selectedTable} records match "${searchQuery}".`
              : tableNotice ?? 'No records in this table.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {visibleTableRows.map((row, rowIdx) => {
            const id = String(row[ADMIN_TABLE_ID[selectedTable]] ?? rowIdx);
            const draft = tableDrafts[id] ?? {};
            const editedRole = String(draft.role ?? row.role ?? 'student');
            const isSaving = tableSavingId === id;

            return (
              <motion.div
                key={`${selectedTable}-${id}-${rowIdx}`}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.2,
                  delay: Math.min(rowIdx, 8) * 0.02,
                  ease: PORTAL_EASE,
                }}
                className="portal-tile grid grid-cols-1 lg:grid-cols-[minmax(160px,190px)_minmax(0,1fr)_auto] items-start lg:items-end gap-3"
              >
                <div className="min-w-0 lg:pb-2">
                  <div className="text-[13px] font-semibold" style={{ color: 'var(--c-text-2)' }}>
                    Record ID
                  </div>
                  <div
                    className="truncate text-[14px] font-bold crest-mono mt-0.5"
                    style={{ color: 'var(--c-text)' }}
                    title={id}
                  >
                    {id}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2.5 min-w-0 w-full">
                  {ADMIN_TABLE_FIELDS[selectedTable].map((field) => {
                    if (
                      selectedTable === 'users' &&
                      field === 'customMaxCredits' &&
                      editedRole !== 'student'
                    ) {
                      return null;
                    }

                    const fieldLabel =
                      selectedTable === 'users' && field === 'studentId'
                        ? getUserIdFieldLabel(editedRole)
                        : FIELD_LABELS[field] ?? field;

                    return (
                      <label key={field} className="min-w-0 flex flex-col gap-1">
                        <span
                          className="text-[13px] font-semibold truncate"
                          style={{ color: 'var(--c-text-2)' }}
                        >
                          {fieldLabel}
                        </span>

                        {selectedTable === 'users' && field === 'role' ? (
                          <select
                            value={editedRole}
                            onChange={(event) => onUpdateFieldDraft(id, field, event.target.value)}
                            aria-label={`${id} account role`}
                            className="crest-native w-full"
                          >
                            {USER_ROLE_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </select>
                        ) : selectedTable === 'users' && field === 'customMaxCredits' ? (
                          <div className="flex flex-col gap-1">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={draft[field] ?? ''}
                              placeholder="Auto (14/16/18)"
                              onChange={(event) =>
                                onUpdateFieldDraft(id, field, event.target.value)
                              }
                              aria-label={`${id} maximum credits override`}
                              className="crest-native crest-mono w-full"
                            />
                            <span className="crest-subtle crest-tabular">
                              Current cap: {String(row.maxCredits ?? 'Auto')} Cr/sem
                            </span>
                          </div>
                        ) : field === 'isArchived' ? (
                          <select
                            value={draft[field] ?? 'false'}
                            onChange={(event) => onUpdateFieldDraft(id, field, event.target.value)}
                            aria-label={`${id} archived`}
                            className="crest-native w-full"
                          >
                            <option value="false">false</option>
                            <option value="true">true</option>
                          </select>
                        ) : (
                          <input
                            type="text"
                            value={draft[field] ?? ''}
                            onChange={(event) => onUpdateFieldDraft(id, field, event.target.value)}
                            aria-label={`${id} ${field}`}
                            className="crest-native w-full"
                          />
                        )}
                      </label>
                    );
                  })}
                </div>

                <div className="flex justify-end lg:pb-0.5">
                  <PortalTactileButton
                    variant="accent"
                    disabled={isSaving}
                    onClick={() => onSaveRow(row)}
                    iconKey={isSaving ? 'saving' : 'save'}
                    icon={
                      isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    <span>{isSaving ? 'Saving…' : 'Save'}</span>
                  </PortalTactileButton>
                </div>
              </motion.div>
            );
          })}

          {filteredTableRows.length > tableVisibleCount && (
            <div className="flex items-center justify-between gap-3 pt-1 flex-wrap">
              <span className="crest-subtle crest-tabular">
                Showing {visibleTableRows.length} of {filteredTableRows.length} records
              </span>
              <PortalTactileButton variant="soft" onClick={onLoadMoreRows}>
                Load {TABLE_PAGE_SIZE} more
              </PortalTactileButton>
            </div>
          )}
        </div>
      )}
    </PortalMotionCard>
  );
}
