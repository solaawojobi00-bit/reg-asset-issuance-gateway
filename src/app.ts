import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { Container } from './container.js';
import { createIssuanceRouter } from './issuance/routes.js';
import { createSep8Router } from './sep8/routes.js';
import { createWhitelistRouter } from './whitelist/routes.js';

export function createApp(container: Container): Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(
    '/whitelist',
    createWhitelistRouter(container.whitelistService, container.auditRepository),
  );
  app.use('/sep8', createSep8Router(container.sep8ApproveService));
  app.use('/issuance', createIssuanceRouter(container.issuanceService));

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
