'use client';

import { useEffect, useRef, useState } from 'react';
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

export type RealtimeTransport = 'websocket' | 'sse' | 'offline';

function resolveWebSocketUrl(apiBaseUrl: string): string | null {
  try {
    const base =
      apiBaseUrl.startsWith('http://') || apiBaseUrl.startsWith('https://')
        ? new URL(apiBaseUrl)
        : new URL(apiBaseUrl, window.location.origin);
    base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
    base.pathname = '/ws';
    base.search = '';
    base.hash = '';
    return base.toString();
  } catch {
    return null;
  }
}

/**
 * Subscribes to real-time seat, capacity, draft-plan, and seat-request updates.
 * Uses native WebSocket (/ws) first with automatic reconnect and heartbeat,
 * falling back to Server-Sent Events (/api/events) if WebSocket is unavailable.
 */
export function useRealtimeSync(onSeatUpdate?: (event: RealtimeSeatEvent) => void): {
  connected: boolean;
  transport: RealtimeTransport;
  lastEventAt: string | null;
} {
  const [connected, setConnected] = useState(false);
  const [transport, setTransport] = useState<RealtimeTransport>('offline');
  const [lastEventAt, setLastEventAt] = useState<string | null>(null);
  const onSeatUpdateRef = useRef(onSeatUpdate);
  onSeatUpdateRef.current = onSeatUpdate;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let disposed = false;
    let ws: WebSocket | null = null;
    let sse: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let retryAttempt = 0;

    const clearTimers = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const closeSse = () => {
      if (sse) {
        sse.close();
        sse = null;
      }
    };

    const closeWs = () => {
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch {
          // ignore
        }
        ws = null;
      }
    };

    const connectSseFallback = () => {
      if (disposed || typeof EventSource === 'undefined') return;
      // Preserve an already-active or connecting SSE fallback stream instead of thrashing it
      if (sse && sse.readyState !== EventSource.CLOSED) return;
      closeSse();
      const source = new EventSource(`${API_BASE_URL}/api/events`);
      sse = source;

      source.onopen = () => {
        if (disposed) return;
        setConnected(true);
        setTransport('sse');
      };

      source.onmessage = (msg) => {
        if (disposed) return;
        try {
          const parsed = JSON.parse(msg.data) as { type?: string; data?: RealtimeSeatEvent };
          if (parsed?.data) {
            setLastEventAt(parsed.data.timestamp ?? new Date().toISOString());
            onSeatUpdateRef.current?.(parsed.data);
          }
        } catch {
          // Ignore malformed SSE heartbeats
        }
      };

      source.onerror = () => {
        if (disposed) return;
        setConnected(false);
        setTransport('offline');
      };
    };

    const scheduleReconnect = () => {
      if (disposed) return;
      clearTimers();
      const sseHealthy = Boolean(sse && sse.readyState === EventSource.OPEN);
      const delayMs = sseHealthy
        ? 30_000
        : Math.min(10_000, 1000 * Math.pow(2, Math.min(retryAttempt, 4)));
      retryAttempt += 1;
      reconnectTimer = window.setTimeout(() => {
        if (!disposed) connectWebSocket();
      }, delayMs);
    };

    const connectWebSocket = () => {
      if (disposed) return;
      const wsUrl = typeof WebSocket !== 'undefined' ? resolveWebSocketUrl(API_BASE_URL) : null;
      if (!wsUrl) {
        connectSseFallback();
        return;
      }

      closeWs();
      let opened = false;

      try {
        const socket = new WebSocket(wsUrl);
        ws = socket;

        socket.onopen = () => {
          if (disposed) {
            socket.close();
            return;
          }
          opened = true;
          retryAttempt = 0;
          closeSse();
          setConnected(true);
          setTransport('websocket');

          if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
          heartbeatTimer = window.setInterval(() => {
            if (socket.readyState === WebSocket.OPEN) {
              try {
                socket.send(JSON.stringify({ type: 'ping' }));
              } catch {
                // ignore
              }
            }
          }, 25_000);
        };

        socket.onmessage = (msg) => {
          if (disposed) return;
          try {
            const parsed = JSON.parse(String(msg.data)) as {
              type?: string;
              data?: RealtimeSeatEvent;
              timestamp?: string;
            };
            if (parsed?.type === 'connected') {
              setConnected(true);
              setTransport('websocket');
              return;
            }
            if (parsed?.type === 'pong') {
              return;
            }
            if (parsed?.data) {
              setLastEventAt(parsed.data.timestamp ?? parsed.timestamp ?? new Date().toISOString());
              onSeatUpdateRef.current?.(parsed.data);
            }
          } catch {
            // Ignore malformed WebSocket frames
          }
        };

        socket.onerror = () => {
          // Close handler will run and trigger fallback/reconnect
        };

        socket.onclose = () => {
          if (disposed) return;
          clearTimers();
          if (!opened) {
            // WebSocket failed before handshake — fall back to SSE immediately and retry WS later
            connectSseFallback();
          } else {
            setConnected(false);
            setTransport('offline');
          }
          scheduleReconnect();
        };
      } catch {
        connectSseFallback();
        scheduleReconnect();
      }
    };

    connectWebSocket();

    return () => {
      disposed = true;
      clearTimers();
      closeWs();
      closeSse();
      setConnected(false);
      setTransport('offline');
    };
  }, []);

  return { connected, transport, lastEventAt };
}
