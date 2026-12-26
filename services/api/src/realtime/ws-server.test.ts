import http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { InMemoryEventBus } from '../adapters/event-bus-in-memory';
import { attachRealtimeWebSocketServer, RealtimeWebSocketHandle } from './ws-server';

async function startTestWsServer() {
  const eventBus = new InMemoryEventBus();
  await eventBus.start();
  const server = http.createServer((_req, res) => {
    res.statusCode = 200;
    res.end('ok');
  });
  const wsHandle = attachRealtimeWebSocketServer(server, eventBus, { heartbeatMs: 60_000 });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Could not determine test server port');
  }

  return {
    port: addr.port,
    eventBus,
    server,
    wsHandle,
  };
}

describe('Realtime WebSocket Server (/ws)', () => {
  const cleanups: Array<() => Promise<void>> = [];

  afterEach(async () => {
    while (cleanups.length > 0) {
      const fn = cleanups.pop();
      if (fn) await fn();
    }
  });

  it('completes handshake, sends connected banner, responds to ping, and broadcasts EventBus updates', async () => {
    const { port, eventBus, server, wsHandle } = await startTestWsServer();
    cleanups.push(async () => {
      wsHandle.close();
      await eventBus.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const received: Array<Record<string, unknown>> = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for WS connected')), 3000);
      ws.addEventListener('message', (evt) => {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        received.push(parsed);
        if (parsed.type === 'connected') {
          clearTimeout(timeout);
          resolve();
        }
      });
      ws.addEventListener('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    expect(received[0]?.type).toBe('connected');
    expect(received[0]?.transport).toBe('websocket');
    expect(wsHandle.getClientCount()).toBe(1);

    // Ping -> Pong
    const pongPromise = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for pong')), 2000);
      const onMsg = (evt: MessageEvent) => {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        if (parsed.type === 'pong') {
          clearTimeout(timeout);
          ws.removeEventListener('message', onMsg);
          resolve(parsed);
        }
      };
      ws.addEventListener('message', onMsg);
    });
    ws.send(JSON.stringify({ type: 'ping' }));
    const pong = await pongPromise;
    expect(pong.type).toBe('pong');

    // EventBus publish -> instant WebSocket broadcast
    const updatePromise = new Promise<Record<string, unknown>>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for seat-update')), 2000);
      const onMsg = (evt: MessageEvent) => {
        const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
        if (parsed.type === 'update') {
          clearTimeout(timeout);
          ws.removeEventListener('message', onMsg);
          resolve(parsed);
        }
      };
      ws.addEventListener('message', onMsg);
    });

    await eventBus.publish({
      type: 'seat-update',
      payload: { sectionId: 'CSE327-01', delta: 1 },
      timestamp: '2026-12-25T12:00:00.000Z',
    });

    const updateMsg = await updatePromise;
    expect(updateMsg.type).toBe('update');
    expect((updateMsg.data as { type?: string })?.type).toBe('seat-update');
    expect((updateMsg.data as { payload?: { sectionId?: string } })?.payload?.sectionId).toBe(
      'CSE327-01'
    );

    ws.close();
    await new Promise((r) => setTimeout(r, 80));
    expect(wsHandle.getClientCount()).toBe(0);
  });

  it('rejects upgrade requests on non-/ws paths cleanly', async () => {
    const { port, eventBus, server, wsHandle } = await startTestWsServer();
    cleanups.push(async () => {
      wsHandle.close();
      await eventBus.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const failed = await new Promise<boolean>((resolve) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/wrong-path`);
      ws.addEventListener('error', () => resolve(true));
      ws.addEventListener('open', () => {
        ws.close();
        resolve(false);
      });
    });

    expect(failed).toBe(true);
    expect(wsHandle.getClientCount()).toBe(0);
  });

  it('fans out EventBus broadcasts to multiple concurrent clients and prunes disconnected ones', async () => {
    const { port, eventBus, server, wsHandle } = await startTestWsServer();
    cleanups.push(async () => {
      wsHandle.close();
      await eventBus.stop();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    });

    const connectClient = () =>
      new Promise<WebSocket>((resolve, reject) => {
        const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
        const timeout = setTimeout(() => reject(new Error('Timed out connecting WS client')), 3000);
        ws.addEventListener('message', (evt) => {
          const parsed = JSON.parse(String(evt.data)) as { type?: string };
          if (parsed.type === 'connected') {
            clearTimeout(timeout);
            resolve(ws);
          }
        });
        ws.addEventListener('error', (err) => {
          clearTimeout(timeout);
          reject(err);
        });
      });

    const [wsA, wsB] = await Promise.all([connectClient(), connectClient()]);
    expect(wsHandle.getClientCount()).toBe(2);

    const waitUpdate = (ws: WebSocket) =>
      new Promise<Record<string, unknown>>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Timed out waiting for update')), 2000);
        const onMsg = (evt: MessageEvent) => {
          const parsed = JSON.parse(String(evt.data)) as Record<string, unknown>;
          if (parsed.type === 'update') {
            clearTimeout(timeout);
            ws.removeEventListener('message', onMsg);
            resolve(parsed);
          }
        };
        ws.addEventListener('message', onMsg);
      });

    const pA = waitUpdate(wsA);
    const pB = waitUpdate(wsB);

    await eventBus.publish({
      type: 'draft_plan_updated',
      payload: { studentId: '2412159042', sectionIds: ['CSE327-01'] },
      timestamp: '2026-12-25T12:10:00.000Z',
    });

    const [msgA, msgB] = await Promise.all([pA, pB]);
    expect((msgA.data as { type?: string })?.type).toBe('draft_plan_updated');
    expect((msgB.data as { type?: string })?.type).toBe('draft_plan_updated');

    wsA.close();
    await new Promise((r) => setTimeout(r, 80));
    expect(wsHandle.getClientCount()).toBe(1);

    wsB.close();
    await new Promise((r) => setTimeout(r, 80));
    expect(wsHandle.getClientCount()).toBe(0);
  });
});
