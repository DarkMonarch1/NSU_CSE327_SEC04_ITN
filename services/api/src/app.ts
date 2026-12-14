import express, { Request, Response } from 'express';
import cors from 'cors';
import { createContainer, AppServices } from './container';
import { buildRouter, apiNotFound, apiErrorHandler } from './routes';

export interface CreateAppOptions {
  services?: AppServices;
}

/**
 * Builds the Express application.
 *
 * Accepts injected services so tests can supply a fresh in-memory container
 * per test without touching module-level state.
 */
export function createApp(options: CreateAppOptions = {}) {
  const services = options.services ?? createContainer();
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '1mb' }));

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'smartadvisor-api'
    });
  });

  app.get('/', (_req: Request, res: Response) => {
    res.status(200).json({
      message: 'Welcome to SmartAdvisor NSU API',
      course: 'CSE 327 Sec 04',
      supervisor: 'Intisar Tahmeed (ITN)'
    });
  });

  app.use(buildRouter(services));

  app.use(apiNotFound);
  app.use(apiErrorHandler);

  return app;
}

export const app = createApp();
