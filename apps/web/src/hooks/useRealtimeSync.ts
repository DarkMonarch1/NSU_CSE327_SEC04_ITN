'use client';

import { useEffect, useState } from 'react';
import { API_BASE_URL } from '@/lib/api';

export interface RealtimeSeatEvent {
  type: string;
  payload?: {
    sectionId?: string;
    sectionNumber?: string;
    courseCode?: string;
    delta?: number;
    capacity?: number;
    enrolled?: number;
    maxRoomCapacity?: number;
    status?: string;
    decision?: string;
    reason?: string;
    id?: string;
    studentId?: string;
    studentName?: string;
    studentEmail?: string;
    transactionId?: string;
    sectionIds?: string[];
    [key: string]: unknown;
  };
  timestamp?: string;
}

/**
 * Subscribes to Server-Sent Events (/api/events) for live seat-count updates.
 */
export function useRealtimeSync(onSeatUpdate?: (event: RealtimeSeatEvent) => void): {
  connected: boolean;
  lastEventAt: string | null;
} {
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
      return;
    }

    const source = new EventSource(`${API_BASE_URL}/api/events`);

    source.onopen = () => {
      setConnected(true);
    };

    source.onmessage = (msg) => {
      try {
        const parsed = JSON.parse(msg.data) as { type?: string; data?: RealtimeSeatEvent };
        if (parsed?.data) {
          setLastEventAt(parsed.data.timestamp ?? new Date().toISOString());
          onSeatUpdate?.(parsed.data);
        }
      } catch {
        // Ignore malformed SSE heartbeats
      }
    };

    source.onerror = () => {
      setConnected(false);
    };

    return () => {
      source.close();
      setConnected(false);
    };
  }, [onSeatUpdate]);

  return { connected, lastEventAt };
}
