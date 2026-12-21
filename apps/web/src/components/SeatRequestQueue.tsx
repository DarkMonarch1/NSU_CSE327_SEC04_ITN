'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useSmartAdvisor } from '@/store/smartAdvisorStore';
import { api, ApiError, ApiSeatRequest } from '@/lib/api';
import {
  Bell,
  CheckCircle2,
  RefreshCw,
  UserCheck,
  XCircle,
  Loader2,
  Clock
} from 'lucide-react';

const ITN_FACULTY_EMAIL = 'intisar.naheen@northsouth.edu';

interface SeatRequestQueueProps {
  /** Show a muted empty-state instead of hiding the card entirely. */
  showWhenEmpty?: boolean;
  /** Compact layout for embedded usage. */
  compact?: boolean;
}

/**
 * Live pending full-seat request queue for the ITN course supervisor.
 *
 * Fetches GET /api/faculty/seat-requests?status=pending (RBAC: ITN only),
 * refreshes on SSE `seat_request_created` / `seat_request_resolved` events
 * (via the store's seatRequestRevision), and resolves requests through
 * POST /api/faculty/seat-requests/:id/decide.
 */
export function SeatRequestQueue({ showWhenEmpty = false, compact = false }: SeatRequestQueueProps) {
  const { session } = useAuth();
  const { seatRequestRevision } = useSmartAdvisor();
  const isItn =
    (session?.role === 'faculty' || session?.role === 'chair_ece') &&
    session.email?.trim().toLowerCase() === ITN_FACULTY_EMAIL;

  const [requests, setRequests] = useState<ApiSeatRequest[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [decidingId, setDecidingId] = useState<string | null>(null);

  const loadRequests = useCallback(async () => {
    if (!isItn || !session?.token) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.listFacultySeatRequests(session.token, { status: 'pending' });
      setRequests(res.requests ?? []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not load seat requests.');
    } finally {
      setLoading(false);
    }
  }, [isItn, session?.token]);

  useEffect(() => {
    if (!isItn || !session?.token) {
      setRequests([]);
      return;
    }
    void loadRequests();
  }, [isItn, session?.token, seatRequestRevision, loadRequests]);

  if (!isItn) return null;

  const handleDecision = async (request: ApiSeatRequest, decision: 'approve' | 'reject') => {
    if (!session?.token || decidingId) return;
    setDecidingId(request.id);
    setError(null);
    setNotice(null);
    try {
      const result = await api.decideSeatRequest(session.token, request.id, decision);
      setRequests((prev) => prev.filter((item) => item.id !== request.id));
      if (decision === 'approve') {
        const receiptSuffix = result.receipt?.transactionId
          ? ` Receipt ${result.receipt.transactionId}.`
          : '';
        setNotice(
          `Approved & auto-enrolled ${request.studentName} (${request.studentId}) in ${request.courseCode} Sec ${request.sectionNumber}; capacity expanded by 1 seat within the room limit.${receiptSuffix}`
        );
      } else {
        setNotice(`Rejected seat request for ${request.studentName} (${request.studentId}) in ${request.courseCode} Sec ${request.sectionNumber}. The student was notified by email.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not resolve the seat request.');
    } finally {
      setDecidingId(null);
    }
  };

  return (
    <section
      className={`bg-white dark:bg-slate-900 dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm overflow-hidden ${
        compact ? 'p-4 space-y-3' : 'p-5 space-y-4'
      }`}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="relative inline-flex items-center justify-center w-8 h-8 rounded-xl bg-amber-50 text-amber-700 border border-amber-200">
            <Bell className="w-4 h-4" />
            {requests.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shadow-sm">
                {requests.length}
              </span>
            )}
          </span>
          <div>
            <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-2">
              Pending Seat Requests
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                ITN Approval Only
              </span>
            </h2>
            <p className="text-[11px] text-slate-500">
              Full-section requests routed exclusively to Intisar Tahmid Naheen [ITN]
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadRequests()}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {loading && requests.length === 0 ? (
        <div className="p-6 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin text-nsu-teal" />
          Loading pending seat requests...
        </div>
      ) : requests.length === 0 ? (
        showWhenEmpty ? (
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 text-center text-xs text-slate-500 dark:text-slate-400">
            No pending seat requests. New ITN approval requests will appear here live.
          </div>
        ) : null
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {requests.map((request) => {
            const busy = decidingId === request.id;
            return (
              <div
                key={request.id}
                className="p-4 rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/30 dark:bg-amber-500/5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 text-nsu-teal" />
                      {request.studentName}
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-500">
                      ID {request.studentId} &bull; {request.studentEmail}
                    </div>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 uppercase tracking-wider shrink-0">
                    Pending ITN
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono font-bold text-nsu-navy tabular-nums">
                    {request.courseCode} &bull; Section {request.sectionNumber}
                  </span>
                  <span className="text-[10px] text-slate-500 font-mono flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {new Date(request.createdAt).toLocaleString()}
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900/80 dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 rounded-lg p-2.5 leading-relaxed break-words">
                  &ldquo;{request.reason}&rdquo;
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || decidingId !== null}
                    onClick={() => void handleDecision(request, 'approve')}
                    className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    <span>Approve &amp; Auto-Enroll</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || decidingId !== null}
                    onClick={() => void handleDecision(request, 'reject')}
                    className="px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/30 bg-white dark:bg-slate-900 dark:bg-slate-800 hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-700 dark:text-rose-300 text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
