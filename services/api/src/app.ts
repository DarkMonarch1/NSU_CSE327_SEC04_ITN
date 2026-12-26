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
  if (!(options.services as AppServices | undefined)) {
    throw new Error('createApp requires injected services; use await appPromise or createAppAsync.');
  }
  const services = options.services as AppServices;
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
      supervisor: 'Intisar Tahmid Naheen [ITN]'
    });
  });

  app.use(buildRouter(services));

  app.use(apiNotFound);
  app.use(apiErrorHandler);

  return app;
}

export async function createAppWithServices(options: CreateAppOptions = {}) {
  const services = options.services ?? (await createContainer());
  const app = createApp({ services });
  return { app, services };
}

export async function createAppAsync(options: CreateAppOptions = {}) {
  const { app } = await createAppWithServices(options);
  return app;
}

export const runtimePromise = createAppWithServices();
export const appPromise = runtimePromise.then((runtime) => runtime.app);
