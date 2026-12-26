import './config/env';
import http from 'node:http';
import dotenv from 'dotenv';
import { runtimePromise } from './app';
import { attachRealtimeWebSocketServer } from './realtime/ws-server';

dotenv.config();

const PORT = process.env.PORT || 4000;

runtimePromise.then(({ app, services }) => {
  const server = http.createServer(app);
  attachRealtimeWebSocketServer(server, services.eventBus);

  server.listen(PORT, () => {
    console.log(`[SmartAdvisor API] Server listening on port ${PORT} (HTTP + WebSocket /ws + SSE /api/events)`);
  });
});
