import crypto from 'node:crypto';
import type { IncomingMessage, Server as HttpServer } from 'node:http';
import type { Duplex } from 'node:stream';
import type { Event, EventBus } from '../ports/event-bus';

const WS_MAGIC_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const REALTIME_CHANNELS = [
  'seat-update',
  'seat_request_created',
  'seat_request_resolved',
  'capacity-update',
  'draft_plan_updated',
  'advising_window_updated',
] as const;

const OPCODE_CONTINUATION = 0x0;
const OPCODE_TEXT = 0x1;
const OPCODE_CLOSE = 0x8;
const OPCODE_PING = 0x9;
const OPCODE_PONG = 0xa;

function encodeFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeTextFrame(text: string): Buffer {
  return encodeFrame(OPCODE_TEXT, Buffer.from(text, 'utf8'));
}

interface ParsedFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
  bytesConsumed: number;
}

function tryParseFrame(buf: Buffer): ParsedFrame | null {
  if (buf.length < 2) return null;
  const firstByte = buf[0];
  const secondByte = buf[1];
  const fin = (firstByte & 0x80) !== 0;
  const opcode = firstByte & 0x0f;
  const masked = (secondByte & 0x80) !== 0;
  let payloadLen = secondByte & 0x7f;
  let offset = 2;

  if (payloadLen === 126) {
    if (buf.length < offset + 2) return null;
    payloadLen = buf.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLen === 127) {
    if (buf.length < offset + 8) return null;
    const bigLen = buf.readBigUInt64BE(offset);
    if (bigLen > BigInt(1024 * 1024)) {
      throw new Error('WebSocket frame too large');
    }
    payloadLen = Number(bigLen);
    offset += 8;
  }

  let maskKey: Buffer | null = null;
  if (masked) {
    if (buf.length < offset + 4) return null;
    maskKey = buf.subarray(offset, offset + 4);
    offset += 4;
  }

  if (buf.length < offset + payloadLen) return null;

  const rawPayload = buf.subarray(offset, offset + payloadLen);
  const payload = Buffer.allocUnsafe(payloadLen);
  if (maskKey) {
    for (let i = 0; i < payloadLen; i += 1) {
      payload[i] = rawPayload[i] ^ maskKey[i & 3];
    }
  } else {
    rawPayload.copy(payload);
  }

  return {
    fin,
    opcode,
    payload,
    bytesConsumed: offset + payloadLen,
  };
}

const MAX_MESSAGE_BYTES = 1024 * 1024;

interface WsClient {
  socket: Duplex;
  alive: boolean;
  buffer: Buffer;
  fragmentChunks: Buffer[];
  fragmentBytes: number;
}

export interface RealtimeWebSocketHandle {
  getClientCount(): number;
  broadcast(message: Record<string, unknown>): void;
  close(): void;
}

/**
 * Attaches an RFC 6455 WebSocket realtime hub on `/ws` backed by the EventBus.
 * Runs alongside the existing HTTP SSE `/api/events` endpoint with zero external dependencies.
 */
export function attachRealtimeWebSocketServer(
  server: HttpServer,
  eventBus: EventBus,
  options: { path?: string; heartbeatMs?: number } = {}
): RealtimeWebSocketHandle {
  const wsPath = options.path ?? '/ws';
  const heartbeatMs = options.heartbeatMs ?? 25_000;
  const clients = new Set<WsClient>();

  const safeWrite = (client: WsClient, frame: Buffer) => {
    if (client.socket.destroyed || !client.socket.writable) {
      clients.delete(client);
      return;
    }
    try {
      client.socket.write(frame);
    } catch {
      clients.delete(client);
      client.socket.destroy();
    }
  };

  const sendJson = (client: WsClient, payload: Record<string, unknown>) => {
    safeWrite(client, encodeTextFrame(JSON.stringify(payload)));
  };

  const broadcast = (payload: Record<string, unknown>) => {
    if (clients.size === 0) return;
    const frame = encodeTextFrame(JSON.stringify(payload));
    for (const client of Array.from(clients)) {
      safeWrite(client, frame);
    }
  };

  const forwardEvent = (event: Event) => {
    broadcast({ type: 'update', data: event });
  };

  const unsubscribers = REALTIME_CHANNELS.map((channel) =>
    eventBus.subscribe(channel, forwardEvent)
  );

  const handleUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?')[0];
    if (pathname !== wsPath) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const upgradeHeader = String(req.headers.upgrade ?? '').toLowerCase();
    const keyHeader = req.headers['sec-websocket-key'];
    if (upgradeHeader !== 'websocket' || typeof keyHeader !== 'string' || !keyHeader.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const acceptKey = crypto
      .createHash('sha1')
      .update(keyHeader.trim() + WS_MAGIC_GUID)
      .digest('base64');

    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      '\r\n',
    ].join('\r\n');

    socket.write(responseHeaders);

    const client: WsClient = {
      socket,
      alive: true,
      buffer: head && head.length > 0 ? Buffer.from(head) : Buffer.alloc(0),
      fragmentChunks: [],
      fragmentBytes: 0,
    };
    clients.add(client);

    const cleanup = () => {
      clients.delete(client);
    };

    const processBuffer = () => {
      try {
        while (client.buffer.length >= 2) {
          const parsed = tryParseFrame(client.buffer);
          if (!parsed) break;
          client.buffer = client.buffer.subarray(parsed.bytesConsumed);
          client.alive = true;

          if (parsed.opcode === OPCODE_PING) {
            safeWrite(client, encodeFrame(OPCODE_PONG, parsed.payload));
          } else if (parsed.opcode === OPCODE_PONG) {
            client.alive = true;
          } else if (parsed.opcode === OPCODE_CLOSE) {
            safeWrite(client, encodeFrame(OPCODE_CLOSE, Buffer.alloc(0)));
            socket.end();
            cleanup();
            return;
          } else if (parsed.opcode === OPCODE_TEXT || parsed.opcode === OPCODE_CONTINUATION) {
            client.fragmentBytes += parsed.payload.length;
            if (client.fragmentBytes > MAX_MESSAGE_BYTES) {
              throw new Error('WebSocket message too large');
            }
            client.fragmentChunks.push(parsed.payload);
            if (parsed.fin) {
              const messageText = Buffer.concat(client.fragmentChunks).toString('utf8');
              client.fragmentChunks = [];
              client.fragmentBytes = 0;
              try {
                const msg = JSON.parse(messageText) as { type?: string };
                if (msg?.type === 'ping') {
                  sendJson(client, { type: 'pong', timestamp: new Date().toISOString() });
                }
              } catch {
                // Ignore non-JSON client frames
              }
            }
          }
        }
      } catch {
        safeWrite(client, encodeFrame(OPCODE_CLOSE, Buffer.alloc(0)));
        socket.destroy();
        cleanup();
      }
    };

    socket.on('data', (chunk: Buffer) => {
      client.buffer = client.buffer.length > 0 ? Buffer.concat([client.buffer, chunk]) : chunk;
      processBuffer();
    });

    socket.on('close', cleanup);
    socket.on('error', cleanup);
    socket.on('end', cleanup);

    sendJson(client, {
      type: 'connected',
      transport: 'websocket',
      timestamp: new Date().toISOString(),
    });

    if (client.buffer.length > 0) {
      processBuffer();
    }
  };

  server.on('upgrade', handleUpgrade);

  const heartbeatTimer = setInterval(() => {
    const pingFrame = encodeFrame(OPCODE_PING, Buffer.alloc(0));
    for (const client of Array.from(clients)) {
      if (!client.alive) {
        clients.delete(client);
        client.socket.destroy();
        continue;
      }
      client.alive = false;
      safeWrite(client, pingFrame);
    }
  }, heartbeatMs);
  heartbeatTimer.unref?.();

  return {
    getClientCount: () => clients.size,
    broadcast,
    close: () => {
      clearInterval(heartbeatTimer);
      server.off('upgrade', handleUpgrade);
      for (const unsub of unsubscribers) unsub();
      for (const client of Array.from(clients)) {
        safeWrite(client, encodeFrame(OPCODE_CLOSE, Buffer.alloc(0)));
        client.socket.destroy();
      }
      clients.clear();
    },
  };
}
